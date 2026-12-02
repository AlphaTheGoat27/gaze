import { describe, expect, it, vi } from "vitest";
import { WebGazerEstimator, type WebGazerLike } from "../src/estimator/webgazer-estimator";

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
