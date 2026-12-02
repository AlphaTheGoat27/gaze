// @vitest-environment jsdom
import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useGaze } from "@gaze/core";
import { MockGazeEstimator, MockGazeProvider, emitGazeScript } from "@gaze/core/test-utils";

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

function X() {
  const { gaze } = useGaze();
  return <span data-testid="x">{gaze ? gaze.x.toFixed(2) : "none"}</span>;
}

async function flush() {
  await act(async () => {
    await Promise.resolve();
  });
}

describe("MockGazeProvider", () => {
  it("plays the script one step per interval when intervalMs is set", async () => {
    vi.useFakeTimers();
    render(
      <MockGazeProvider
        intervalMs={100}
        config={{ smoothingAlpha: 1, stability: "off" }}
        script={[
          { x: 0.1, y: 0.5, timestamp: 0 },
          { x: 0.2, y: 0.5, timestamp: 100 },
          { x: 0.3, y: 0.5, timestamp: 200 },
        ]}
      >
        <X />
      </MockGazeProvider>,
    );
    await flush();
    expect(screen.getByTestId("x").textContent).toBe("none");
    await act(async () => {
      await vi.advanceTimersByTimeAsync(100);
    });
    expect(screen.getByTestId("x").textContent).toBe("0.10");
    await act(async () => {
      await vi.advanceTimersByTimeAsync(200);
    });
    expect(screen.getByTestId("x").textContent).toBe("0.30");
  });

  it("emitGazeScript() drives every mounted mock provider", async () => {
    render(
      <MockGazeProvider script={[]} config={{ smoothingAlpha: 1, stability: "off" }}>
        <X />
      </MockGazeProvider>,
    );
    await flush();
    act(() => emitGazeScript([{ x: 0.7, y: 0.5, regionId: "anything", timestamp: 10 }]));
    expect(screen.getByTestId("x").textContent).toBe("0.70");
  });
});

describe("MockGazeEstimator", () => {
  it("emits only to the given target and stops playback on stop()", async () => {
    vi.useFakeTimers();
    const a = new MockGazeEstimator();
    const b = new MockGazeEstimator();
    const seenA = vi.fn();
    const seenB = vi.fn();
    a.onRawGaze(seenA);
    b.onRawGaze(seenB);
    await a.start();
    await b.start();
    emitGazeScript([{ x: 0.5, y: 0.5, timestamp: 1 }], a);
    expect(seenA).toHaveBeenCalledWith({ x: 0.5, y: 0.5, confidence: 1, timestamp: 1 });
    expect(seenB).not.toHaveBeenCalled();
    b.play([{ x: 0.1, y: 0.1, timestamp: 0 }, { x: 0.2, y: 0.2, timestamp: 50 }], 50);
    vi.advanceTimersByTime(50);
    b.stop();
    vi.advanceTimersByTime(200);
    expect(seenB).toHaveBeenCalledTimes(1);
    a.stop();
  });
});
