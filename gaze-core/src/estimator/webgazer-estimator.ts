import { eyeAspectRatio, eyeAspectRatios } from "../blink/blink-detector";
import { estimateHeadPose, type FaceLandmarks, type HeadPose } from "../head/head-pose";
import type { EyeSample } from "../types";
import { EyeRegression } from "./eye-regression";
import { BaseEstimator } from "./gaze-estimator";

/** The subset of the WebGazer API used here. Typed locally because WebGazer ships no types. */
export interface WebGazerLike {
  setRegression(name: string): WebGazerLike;
  setGazeListener(cb: (data: { x: number; y: number } | null, elapsed: number) => void): WebGazerLike;
  begin(): Promise<unknown> | unknown;
  end(): unknown;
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

const defaultViewport = (): { width: number; height: number } => ({
  width: typeof window === "undefined" ? 1 : window.innerWidth,
  height: typeof window === "undefined" ? 1 : window.innerHeight,
});

/** WebGazer.js integration. This is the only file that talks to WebGazer. */
export class WebGazerEstimator extends BaseEstimator {
  private gazer: WebGazerLike | null = null;
  private running = false;
  private readonly getViewport: () => { width: number; height: number };
  private readonly now: () => number;
  private readonly loader: WebGazerLoader;
  private eyeModels: EyeModels | null = null;

  constructor(options: WebGazerEstimatorOptions) {
    super();
    this.loader = options.loader;
    this.getViewport = options.getViewport ?? defaultViewport;
    this.now = options.now ?? (() => performance.now());
  }

  async start(): Promise<void> {
    if (this.running) return;
    const gazer = await this.loader();
    this.gazer = gazer;
    this.running = true;
    gazer.saveDataAcrossSessions?.(false);
    gazer.setRegression("ridge");
    this.eyeModels = this.attachEyeModels(gazer);
    gazer.setGazeListener((data) => this.handle(data));
    this.hideBuiltInUi(gazer);
    await gazer.begin();
    // Some WebGazer versions re-create their preview elements in begin().
    this.hideBuiltInUi(gazer);
  }

  stop(): void {
    if (!this.running || !this.gazer) return;
    this.running = false;
    this.gazer.end();
    this.gazer = null;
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
    if (!this.running || !data) return;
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
