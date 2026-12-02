import { describe, expect, it, vi } from "vitest";
import { WebGazerEstimator, type WebGazerLike } from "../src/estimator/webgazer-estimator";
import { mesh } from "./helpers/face-mesh";

type Listener = (data: { x: number; y: number } | null, elapsed: number) => void;

function fakeWebGazer() {
  let listener: Listener | null = null;
  const gazer = {
    setRegression: vi.fn(() => gazer),
    setGazeListener: vi.fn((cb: Listener) => {
      listener = cb;
      return gazer;
    }),
    begin: vi.fn(async () => undefined),
    end: vi.fn(),
    showVideoPreview: vi.fn(() => gazer),
    showPredictionPoints: vi.fn(() => gazer),
    showFaceOverlay: vi.fn(() => gazer),
    showFaceFeedbackBox: vi.fn(() => gazer),
    saveDataAcrossSessions: vi.fn(() => gazer),
    recordScreenPosition: vi.fn(),
  };
  const push = (data: { x: number; y: number } | null) => listener?.(data, 0);
  return { gazer: gazer as typeof gazer & WebGazerLike, push };
}

function setup(width = 800, height = 400) {
  const fake = fakeWebGazer();
  const loader = vi.fn(async () => fake.gazer);
  const estimator = new WebGazerEstimator({ loader, getViewport: () => ({ width, height }), now: () => 99 });
  const points = vi.fn();
  estimator.onRawGaze(points);
  return { ...fake, loader, estimator, points };
}

describe("WebGazerEstimator", () => {
  it("loads WebGazer once, disables persistence and hides its built-in UI", async () => {
    const { gazer, loader, estimator } = setup();
    await estimator.start();
    await estimator.start();
    expect(loader).toHaveBeenCalledTimes(1);
    expect(gazer.saveDataAcrossSessions).toHaveBeenCalledWith(false);
    expect(gazer.setRegression).toHaveBeenCalledWith("ridge");
    expect(gazer.begin).toHaveBeenCalledTimes(1);
    expect(gazer.showVideoPreview).toHaveBeenCalledWith(false);
    expect(gazer.showPredictionPoints).toHaveBeenCalledWith(false);
  });

  it("converts WebGazer pixel predictions to normalized raw points", async () => {
    const { estimator, push, points } = setup();
    await estimator.start();
    push({ x: 400, y: 100 });
    expect(points).toHaveBeenCalledWith({ x: 0.5, y: 0.25, confidence: 1, timestamp: 99 });
  });

  it("drops empty predictions and predictions after stop()", async () => {
    const { estimator, push, points, gazer } = setup();
    await estimator.start();
    push(null);
    estimator.stop();
    estimator.stop();
    push({ x: 1, y: 1 });
    expect(points).not.toHaveBeenCalled();
    expect(gazer.end).toHaveBeenCalledTimes(1);
  });

  it("drops predictions when the viewport has no size", async () => {
    const { estimator, push, points } = setup(0, 0);
    await estimator.start();
    push({ x: 1, y: 1 });
    expect(points).not.toHaveBeenCalled();
  });

  it("records calibration targets in screen pixels", async () => {
    const { estimator, gazer } = setup();
    estimator.train(0.5, 0.5);
    expect(gazer.recordScreenPosition).not.toHaveBeenCalled();
    await estimator.start();
    estimator.train(0.25, 0.5);
    expect(gazer.recordScreenPosition).toHaveBeenCalledWith(200, 200, "click");
  });
});

describe("WebGazerEstimator head pose", () => {
  it("attaches the head pose read from the tracker landmarks", async () => {
    const { gazer, estimator, push, points } = setup();
    Object.assign(gazer, {
      getTracker: () => ({ getPositions: () => mesh({ cx: 384, cy: 192, eye: 96 }) }),
      getVideoElementCanvas: () => ({ width: 640, height: 480 }),
    });
    await estimator.start();
    push({ x: 400, y: 100 });
    const sample = points.mock.calls[0]?.[0] as { pose?: { x: number; y: number; scale: number } } | undefined;
    expect(sample?.pose?.x).toBeCloseTo(0.6);
    expect(sample?.pose?.y).toBeCloseTo(0.4);
    expect(sample?.pose?.scale).toBeCloseTo(0.15);
  });

  it("still emits gaze without a pose when landmarks are unavailable or the tracker throws", async () => {
    const { gazer, estimator, push, points } = setup();
    await estimator.start();
    push({ x: 400, y: 100 });
    Object.assign(gazer, { getTracker: () => ({ getPositions: () => null }), getVideoElementCanvas: () => ({ width: 640, height: 480 }) });
    push({ x: 400, y: 100 });
    Object.assign(gazer, {
      getTracker: () => {
        throw new Error("no tracker");
      },
    });
    push({ x: 400, y: 100 });
    expect(points).toHaveBeenCalledTimes(3);
    for (const call of points.mock.calls) expect(call[0]).not.toHaveProperty("pose");
  });

  it("attaches the eye openness read from the eyelid landmarks", async () => {
    const { gazer, estimator, push, points } = setup();
    let ear = 0.3;
    Object.assign(gazer, { getTracker: () => ({ getPositions: () => mesh({ ear }) }) });
    await estimator.start();
    push({ x: 400, y: 100 });
    ear = 0.05;
    push({ x: 400, y: 100 });
    const samples = points.mock.calls.map((c: unknown[]) => c[0] as { eyeOpenness?: number; pose?: unknown });
    expect(samples[0]?.eyeOpenness).toBeCloseTo(0.3);
    expect(samples[1]?.eyeOpenness).toBeCloseTo(0.05);
    // Without the video canvas there is no pose, but openness still comes through.
    expect(samples[0]).not.toHaveProperty("pose");
  });
});