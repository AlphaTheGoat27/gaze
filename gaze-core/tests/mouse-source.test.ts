import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MouseGazeSource, type PointerTarget } from "../src/estimator/mouse-source";

type MoveListener = (e: { clientX: number; clientY: number }) => void;

class FakeTarget implements PointerTarget {
  readonly listeners = new Set<MoveListener>();
  addEventListener(_type: "pointermove", l: MoveListener) {
    this.listeners.add(l);
  }
  removeEventListener(_type: "pointermove", l: MoveListener) {
    this.listeners.delete(l);
  }
  move(clientX: number, clientY: number) {
    for (const l of [...this.listeners]) l({ clientX, clientY });
  }
}

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

function setup(width = 1000, height = 500) {
  const target = new FakeTarget();
  let now = 0;
  const source = new MouseGazeSource({ target, getViewport: () => ({ width, height }), now: () => now, heartbeatMs: 50 });
  const points = vi.fn();
  source.onRawGaze(points);
  return { target, source, points, setNow: (t: number) => (now = t) };
}

describe("MouseGazeSource", () => {
  it("emits the pointer position normalized to the viewport with full confidence", async () => {
    const { target, source, points, setNow } = setup();
    await source.start();
    setNow(12);
    target.move(250, 125);
    expect(points).toHaveBeenCalledWith({ x: 0.25, y: 0.25, confidence: 1, timestamp: 12 });
  });

  it("repeats the last position on a heartbeat so a still mouse keeps tracking", async () => {
    const { target, source, points } = setup();
    await source.start();
    vi.advanceTimersByTime(200);
    expect(points).not.toHaveBeenCalled();
    target.move(500, 250);
    vi.advanceTimersByTime(200);
    expect(points.mock.calls.length).toBe(5);
  });

  it("ignores pointer events when the viewport has no size", async () => {
    const { target, source, points } = setup(0, 0);
    await source.start();
    target.move(10, 10);
    expect(points).not.toHaveBeenCalled();
  });

  it("stops listening and emitting after stop()", async () => {
    const { target, source, points } = setup();
    await source.start();
    await source.start();
    expect(target.listeners.size).toBe(1);
    target.move(100, 100);
    source.stop();
    source.stop();
    expect(target.listeners.size).toBe(0);
    vi.advanceTimersByTime(500);
    expect(points).toHaveBeenCalledTimes(1);
  });

  it("stops delivering to a listener after it unsubscribes", async () => {
    const { target, source } = setup();
    const extra = vi.fn();
    const off = source.onRawGaze(extra);
    await source.start();
    off();
    target.move(1, 1);
    expect(extra).not.toHaveBeenCalled();
  });
});
