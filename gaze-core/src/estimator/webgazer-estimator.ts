import { eyeAspectRatio, eyeAspectRatios } from "../blink/blink-detector";
import { estimateHeadPose, type FaceLandmarks, type HeadPose } from "../head/head-pose";
import type { EyeSample } from "../types";
import { cameraErrorCodeFromName, GazeStartError } from "../camera/camera-error";
import type { DiagnosticSink } from "../diagnostics/diagnostics-log";
import { EyeRegression } from "./eye-regression";
import { BaseEstimator, type FaceStatus } from "./gaze-estimator";

/** The subset of the WebGazer API used here. Typed locally because WebGazer ships no types. */
export interface WebGazerLike {
  setRegression(name: string): WebGazerLike;
  setGazeListener(cb: (data: { x: number; y: number } | null, elapsed: number) => void): WebGazerLike;
  /** Opens its own camera stream and starts the loop. Rejects when the camera cannot be opened. */
  begin(onFail?: () => void): Promise<unknown> | unknown;
  /** Pauses the loop and removes its elements. Throws when begin() has not built them yet. */
  end(): unknown;
  /** Stops the camera stream begin() opened. end() does not do this. */
  stopVideo?(): unknown;
  showVideoPreview?(show: boolean): WebGazerLike;
  showPredictionPoints?(show: boolean): WebGazerLike;
  showFaceOverlay?(show: boolean): WebGazerLike;
  showFaceFeedbackBox?(show: boolean): WebGazerLike;
  saveDataAcrossSessions?(save: boolean): WebGazerLike;
  recordScreenPosition?(x: number, y: number, type?: string): unknown;
  /** FaceMesh tracker; getPositions() returns the 468 landmarks of the latest frame in video pixels. */
  getTracker?(): { getPositions?(): FaceLandmarks | null | undefined } | null | undefined;
  /** The canvas the tracker reads. Its size is the landmark coordinate space. */
  getVideoElementCanvas?(): { width: number; height: number } | null | undefined;
  /** Registers a regression module (a class WebGazer builds with `new`) under a name. */
  addRegressionModule?(name: string, constructor: new () => unknown): unknown;
  /** Adds a registered regression module next to the first one. WebGazer then trains it with the same samples. */
  addRegression?(name: string): WebGazerLike;
}

export type WebGazerLoader = () => Promise<WebGazerLike>;

export interface WebGazerEstimatorOptions {
  loader: WebGazerLoader;
  getViewport?: () => { width: number; height: number };
  now?: () => number;
  /** Records lifecycle events (library loaded, begin finished, errors). */
  diagnostics?: DiagnosticSink;
}

interface EyeModels {
  /** The user's left eye: WebGazer's `right` patch, because the camera image is not mirrored. */
  left: EyeRegression;
  /** The user's right eye: WebGazer's `left` patch. */
  right: EyeRegression;
  viewport: { current: () => { width: number; height: number } };
}

/**
 * Eye models live as long as the WebGazer singleton does: its module registry cannot unregister, and a
 * restart (stop, start) should keep what calibration taught them, like WebGazer's own regression.
 */
const eyeModelsByGazer = new WeakMap<object, EyeModels>();

/** A constructor WebGazer can call with `new` that hands back one fixed instance. */
function constructorFor(instance: object): new () => unknown {
  // Returning an object from a constructor makes `new` yield that object.
  return function ConstructEyeModel() {
    return instance;
  } as unknown as new () => unknown;
}

/** Landmarks or predictions older than this no longer count as a face. */
const FACE_STALE_MS = 1500;
/** If begin() returned but nothing has arrived after this long, the model is assumed to be ready anyway. */
const MODEL_GRACE_MS = 12000;
/** FaceMesh points whose coordinates change when a new frame was tracked (nose tip, eye and mouth corners). */
const FINGERPRINT_POINTS = [1, 33, 263, 61, 291] as const;

const errText = (err: unknown): string => (err instanceof Error ? `${err.name}: ${err.message}` : String(err));

const defaultViewport = (): { width: number; height: number } => ({
  width: typeof window === "undefined" ? 1 : window.innerWidth,
  height: typeof window === "undefined" ? 1 : window.innerHeight,
});

/** WebGazer.js integration. This is the only file that talks to WebGazer. */
export class WebGazerEstimator extends BaseEstimator {
  private gazer: WebGazerLike | null = null;
  private running = false;
  private starting: Promise<void> | null = null;
  /** Bumped by stop() and by every start, so a stale start can tell it was cancelled. */
  private token = 0;
  private readonly sink: DiagnosticSink | undefined;
  private readonly getViewport: () => { width: number; height: number };
  private readonly now: () => number;
  private readonly loader: WebGazerLoader;
  private eyeModels: EyeModels | null = null;
  private beganAt: number | null = null;
  private lastLandmarkAt: number | null = null;
  private landmarkFingerprint: number | null = null;
  private lastPredictionAt: number | null = null;
  private lastFrameAt: number | null = null;

  constructor(options: WebGazerEstimatorOptions) {
    super();
    this.loader = options.loader;
    this.sink = options.diagnostics;
    this.getViewport = options.getViewport ?? defaultViewport;
    this.now = options.now ?? (() => performance.now());
  }

  /**
   * Loads and begins WebGazer. Safe to call twice (the second call shares the first) and safe to stop()
   * while pending: the late begin() is undone as soon as it returns. Failures throw a GazeStartError
   * whose code says whether the library failed to load, the camera was refused, or begin() failed.
   */
  start(): Promise<void> {
    if (this.running) return Promise.resolve();
    if (!this.starting) {
      const promise = this.doStart().finally(() => {
        if (this.starting === promise) this.starting = null;
      });
      this.starting = promise;
    }
    return this.starting;
  }

  stop(): void {
    this.token++;
    this.starting = null;
    const gazer = this.gazer;
    this.running = false;
    this.gazer = null;
    this.beganAt = null;
    this.lastLandmarkAt = null;
    this.landmarkFingerprint = null;
    this.lastPredictionAt = null;
    this.lastFrameAt = null;
    if (gazer) this.shutDown(gazer);
  }

  /**
   * Whether a face is tracked, from the most reliable signal available: FaceMesh landmarks that keep
   * changing, then recent non-null gaze predictions. It must not depend on predictions alone: the ridge
   * regression predicts nothing until calibration has trained it, and calibration waits for a face.
   */
  faceStatus(): FaceStatus {
    const now = this.now();
    this.pollLandmarks(now);
    const fresh = (at: number | null): boolean => at !== null && now - at <= FACE_STALE_MS;
    const landmarks = fresh(this.lastLandmarkAt);
    const predictions = fresh(this.lastPredictionAt);
    const framesAdvancing = fresh(this.lastFrameAt) || landmarks;
    const loopSeen = this.lastLandmarkAt !== null || this.lastFrameAt !== null || this.lastPredictionAt !== null;
    const modelReady = this.running && this.beganAt !== null && (loopSeen || now - this.beganAt >= MODEL_GRACE_MS);
    const signal = landmarks ? "landmarks" : predictions ? "predictions" : "none";
    return { modelReady, present: landmarks || predictions, signal, framesAdvancing };
  }

  /** Reads the tracker's latest landmarks. A new frame is recognised by its coordinates changing. */
  private pollLandmarks(now: number): void {
    try {
      const positions = this.gazer?.getTracker?.()?.getPositions?.();
      if (!positions || positions.length === 0) return;
      let fingerprint = 0;
      let used = 0;
      for (const i of FINGERPRINT_POINTS) {
        const x = positions[i]?.[0];
        const y = positions[i]?.[1];
        if (x === undefined || y === undefined || !Number.isFinite(x) || !Number.isFinite(y)) continue;
        fingerprint += x * 1.31 + y;
        used++;
      }
      if (used === 0) return;
      if (fingerprint !== this.landmarkFingerprint) {
        this.landmarkFingerprint = fingerprint;
        this.lastLandmarkAt = now;
      }
    } catch {
      // A tracker without a landmark API is covered by the prediction signal.
    }
  }

  private async doStart(): Promise<void> {
    const token = ++this.token;
    let gazer: WebGazerLike;
    try {
      gazer = await this.loader();
    } catch (err: unknown) {
      this.sink?.("estimator", "WebGazer failed to load", errText(err), "tracker-load-failed");
      throw new GazeStartError("tracker-load-failed", errText(err));
    }
    if (token !== this.token) return;
    this.sink?.("estimator", "WebGazer loaded");
    this.gazer = gazer;
    this.running = true;
    try {
      gazer.saveDataAcrossSessions?.(false);
      gazer.setRegression("ridge");
      this.eyeModels = this.attachEyeModels(gazer);
      gazer.setGazeListener((data) => this.handle(data));
      this.hideBuiltInUi(gazer);
      await gazer.begin(() => this.sink?.("estimator", "WebGazer could not open the camera"));
    } catch (err: unknown) {
      const code = err instanceof Error ? cameraErrorCodeFromName(err.name) : "unknown";
      const detail = errText(err);
      if (token === this.token) {
        this.running = false;
        this.gazer = null;
        this.shutDown(gazer);
      }
      this.sink?.("estimator", "WebGazer begin() failed", detail, code === "unknown" ? "tracker-start-failed" : code);
      throw new GazeStartError(code === "unknown" ? "tracker-start-failed" : code, detail);
    }
    if (token !== this.token) {
      // stop() ran while begin() was pending: undo what it just built.
      this.shutDown(gazer);
      return;
    }
    // Some WebGazer versions re-create their preview elements in begin().
    this.hideBuiltInUi(gazer);
    this.beganAt = this.now();
    this.sink?.("estimator", "WebGazer started", "waiting for the first face");
  }

  /** Stops WebGazer's loop, its own camera stream and its elements. Each step can throw before begin() has built them. */
  private shutDown(gazer: WebGazerLike): void {
    try {
      gazer.stopVideo?.();
    } catch {
      // stopVideo() throws when begin() never created a stream or its preview elements.
    }
    try {
      gazer.end();
    } catch {
      // end() throws when begin() never created its container. Nothing is left to remove.
    }
  }
  train(x: number, y: number): void {
    const { width, height } = this.getViewport();
    this.gazer?.recordScreenPosition?.(x * width, y * height, "click");
  }

  /**
   * Adds one regression per eye next to WebGazer's own (which stays as the fallback). Returns null when
   * this WebGazer cannot take extra regression modules, in which case only the combined estimate exists.
   */
  private attachEyeModels(gazer: WebGazerLike): EyeModels | null {
    if (!gazer.addRegressionModule || !gazer.addRegression) return null;
    try {
      let models = eyeModelsByGazer.get(gazer);
      if (!models) {
        const viewport = { current: this.getViewport };
        const getViewport = (): { width: number; height: number } => viewport.current();
        models = {
          left: new EyeRegression({ patch: "right", getViewport }),
          right: new EyeRegression({ patch: "left", getViewport }),
          viewport,
        };
        gazer.addRegressionModule(models.left.name, constructorFor(models.left));
        gazer.addRegressionModule(models.right.name, constructorFor(models.right));
        eyeModelsByGazer.set(gazer, models);
      }
      models.viewport.current = this.getViewport;
      gazer.addRegression(models.left.name);
      gazer.addRegression(models.right.name);
      return models;
    } catch {
      // Per-eye models are an improvement, not a requirement: without them the combined estimate is used.
      return null;
    }
  }

  /** One eye's estimate for the frame WebGazer just processed, or undefined while its model is not ready. */
  private eyeSample(model: EyeRegression | undefined, width: number, height: number, openness: number | null): EyeSample | undefined {
    const p = model?.last;
    if (!model || !p) return undefined;
    const quality = model.quality;
    return {
      x: p.x / width,
      y: p.y / height,
      ...(openness !== null ? { openness } : {}),
      ...(quality !== null ? { quality } : {}),
    };
  }

  private handle(data: { x: number; y: number } | null): void {
    if (!this.running) return;
    const at = this.now();
    this.lastFrameAt = at;
    if (!data) return;
    this.lastPredictionAt = at;
    const { width, height } = this.getViewport();
    if (width <= 0 || height <= 0) return;
    const { pose, eyeOpenness, eyes } = this.readFace();
    const leftEye = this.eyeSample(this.eyeModels?.left, width, height, eyes.left);
    const rightEye = this.eyeSample(this.eyeModels?.right, width, height, eyes.right);
    this.emitRaw({
      x: data.x / width,
      y: data.y / height,
      confidence: 1,
      timestamp: this.now(),
      ...(pose ? { pose } : {}),
      ...(eyeOpenness !== null ? { eyeOpenness } : {}),
      ...(leftEye ? { leftEye } : {}),
      ...(rightEye ? { rightEye } : {}),
    });
  }

  /** Head pose and eye openness of the frame WebGazer just processed. Landmarks are read in place and never kept. */
  private readFace(): { pose: HeadPose | null; eyeOpenness: number | null; eyes: { left: number | null; right: number | null } } {
    const none = { pose: null, eyeOpenness: null, eyes: { left: null, right: null } };
    try {
      const landmarks = this.gazer?.getTracker?.()?.getPositions?.();
      if (!landmarks) return none;
      const canvas = this.gazer?.getVideoElementCanvas?.();
      const pose = canvas ? estimateHeadPose(landmarks, { width: canvas.width, height: canvas.height }) : null;
      return { pose, eyeOpenness: eyeAspectRatio(landmarks), eyes: eyeAspectRatios(landmarks) };
    } catch {
      // Pose and openness are optional. A tracker without landmarks must not stop gaze output.
      return none;
    }
  }

  private hideBuiltInUi(gazer: WebGazerLike): void {
    gazer.showVideoPreview?.(false);
    gazer.showPredictionPoints?.(false);
    gazer.showFaceOverlay?.(false);
    gazer.showFaceFeedbackBox?.(false);
  }
}
