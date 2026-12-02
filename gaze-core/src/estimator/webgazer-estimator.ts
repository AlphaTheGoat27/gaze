import { eyeAspectRatio } from "../blink/blink-detector";
import { estimateHeadPose, type FaceLandmarks, type HeadPose } from "../head/head-pose";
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
}

export type WebGazerLoader = () => Promise<WebGazerLike>;

export interface WebGazerEstimatorOptions {
  loader: WebGazerLoader;
  getViewport?: () => { width: number; height: number };
  now?: () => number;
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

  private handle(data: { x: number; y: number } | null): void {
    if (!this.running || !data) return;
    const { width, height } = this.getViewport();
    if (width <= 0 || height <= 0) return;
    const { pose, eyeOpenness } = this.readFace();
    this.emitRaw({
      x: data.x / width,
      y: data.y / height,
      confidence: 1,
      timestamp: this.now(),
      ...(pose ? { pose } : {}),
      ...(eyeOpenness !== null ? { eyeOpenness } : {}),
    });
  }

  /** Head pose and eye openness of the frame WebGazer just processed. Landmarks are read in place and never kept. */
  private readFace(): { pose: HeadPose | null; eyeOpenness: number | null } {
    try {
      const landmarks = this.gazer?.getTracker?.()?.getPositions?.();
      if (!landmarks) return { pose: null, eyeOpenness: null };
      const canvas = this.gazer?.getVideoElementCanvas?.();
      const pose = canvas ? estimateHeadPose(landmarks, { width: canvas.width, height: canvas.height }) : null;
      return { pose, eyeOpenness: eyeAspectRatio(landmarks) };
    } catch {
      // Pose and openness are optional. A tracker without landmarks must not stop gaze output.
      return { pose: null, eyeOpenness: null };
    }
  }

  private hideBuiltInUi(gazer: WebGazerLike): void {
    gazer.showVideoPreview?.(false);
    gazer.showPredictionPoints?.(false);
    gazer.showFaceOverlay?.(false);
    gazer.showFaceFeedbackBox?.(false);
  }
}
