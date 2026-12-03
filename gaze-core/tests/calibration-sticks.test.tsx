// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { GazeProvider, useCalibration, useGazeTuning } from "@gaze/core";
import { MockGazeEstimator } from "@gaze/core/test-utils";
import type { GazeRuntime } from "../src/engine/gaze-runtime";
import { useGazeContext } from "../src/hooks/useGazeContext";

afterEach(cleanup);

/** Like WebGazer: predicts nothing until it has been trained once. */
class UntrainedEstimator extends MockGazeEstimator {
  trained = 0;
  train(): void {
    this.trained++;
  }
}

const seen: GazeRuntime[] = [];

function Probe() {
  const { runtime } = useGazeContext();
  if (!seen.includes(runtime)) seen.push(runtime);
  const c = useCalibration();
  const tuning = useGazeTuning({ storage: null });
  return (
    <div>
      <span data-testid="status">{c.status}</span>
      <button type="button" onClick={() => void c.start().catch(() => undefined)}>
        calibrate
      </button>
      <button type="button" onClick={() => tuning.update({ minCutoff: 0.8, eyeMode: "left" })}>
        tune
      </button>
    </div>
  );
}

describe("a single calibration sticks", () => {
  it("applies the mapping after one run and keeps it across re-renders, a new config object and a tuning change", async () => {
    seen.length = 0;
    const mock = new UntrainedEstimator();
    const feed = setInterval(() => {
      const target = seen[0]?.calibration.getState().point;
      if (mock.trained > 0 && target) mock.emit({ x: target.x * 0.9 + 0.03, y: target.y * 0.9 + 0.04, timestamp: mock.lastTimestamp + 5 });
    }, 5);
    const options = {
      useCamera: false,
      createEstimator: () => mock,
      now: () => mock.lastTimestamp,
      calibration: {
        grid: [0.1, 0.5, 0.9].flatMap((y) => [0.1, 0.5, 0.9].map((x) => ({ x, y }))),
        settleMs: 0,
        sampleMs: 120,
        trainWithoutSamples: true,
      },
    };
    const view = render(
      <GazeProvider config={{ dwellDuration: 700 }} runtimeOptions={options}>
        <Probe />
      </GazeProvider>,
    );
    fireEvent.click(screen.getByText("calibrate"));
    await waitFor(() => expect(screen.getByTestId("status").textContent).toBe("complete"), { timeout: 5000 });
    clearInterval(feed);
    const runtime = seen[0];
    const mapping = runtime?.calibration.mapping;
    expect(mapping).toBeTruthy();
    expect(runtime?.diagnostics.format()).toContain("calibration applied");
    // Apps often pass config inline: a new object on every render must not rebuild the runtime or drop the mapping.
    view.rerender(
      <GazeProvider config={{ dwellDuration: 700 }} runtimeOptions={{ ...options }}>
        <Probe />
      </GazeProvider>,
    );
    fireEvent.click(screen.getByText("tune"));
    expect(seen).toHaveLength(1);
    expect(runtime?.calibration.mapping).toBe(mapping);
    expect(runtime?.engine.getState().calibrationStatus).toBe("complete");
    runtime?.dispose();
  });
});
