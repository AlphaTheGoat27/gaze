// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { useEffect, useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { GazeProvider, useCalibration, useDwell, useGaze, useGazeControls, useGazeEvents, type DwellRegion } from "@gaze/core";
import { FAST_SMOOTHING_CONFIG, MockGazeEstimator, MockGazeProvider, type MockGazeScript } from "@gaze/core/test-utils";

afterEach(cleanup);

// jsdom viewport is 1024 x 768
const LEFT_HALF: DwellRegion = { id: "left", x: 0, y: 0, width: 512, height: 768, dwellDuration: 200 };

function hold(x: number, y: number, from: number, to: number, step = 50): MockGazeScript[] {
  const out: MockGazeScript[] = [];
  for (let t = from; t <= to; t += step) out.push({ x, y, timestamp: t });
  return out;
}

function GazeProbe() {
  const s = useGaze();
  return (
    <div>
      <span data-testid="tracking">{s.isTracking ? "yes" : "no"}</span>
      <span data-testid="x">{s.gaze ? s.gaze.x.toFixed(2) : "none"}</span>
      <span data-testid="camera">{s.cameraStatus}</span>
      <span data-testid="calibration">{s.calibrationStatus}</span>
    </div>
  );
}

function DwellProbe({ regions, cooldown }: { regions: DwellRegion[]; cooldown?: number }) {
  const { progress, completedRegionId, activeRegionId } = useDwell(regions, { cooldown });
  const { on } = useGazeEvents();
  const [completions, setCompletions] = useState(0);
  const [peak, setPeak] = useState(0);
  useEffect(() => on("gaze:dwell-complete", () => setCompletions((n) => n + 1)), [on]);
  useEffect(() => on("gaze:dwell-progress", ({ progress: p }) => setPeak((old) => Math.max(old, p))), [on]);
  return (
    <div>
      <span data-testid="progress">{(progress.left ?? 0).toFixed(2)}</span>
      <span data-testid="peak">{peak.toFixed(2)}</span>
      <span data-testid="completed">{completedRegionId ?? "none"}</span>
      <span data-testid="active">{activeRegionId ?? "none"}</span>
      <span data-testid="completions">{completions}</span>
    </div>
  );
}

describe("useGaze with MockGazeProvider", () => {
  it("reports the scripted gaze position with an active camera and complete calibration", async () => {
    render(
      <MockGazeProvider script={[{ x: 0.25, y: 0.5, timestamp: 0 }]}>
        <GazeProbe />
      </MockGazeProvider>,
    );
    await waitFor(() => expect(screen.getByTestId("tracking").textContent).toBe("yes"));
    expect(screen.getByTestId("x").textContent).toBe("0.25");
    expect(screen.getByTestId("camera").textContent).toBe("active");
    expect(screen.getByTestId("calibration").textContent).toBe("complete");
  });

  it("throws a clear error outside a provider", () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => undefined);
    expect(() => render(<GazeProbe />)).toThrow("Gaze hooks must be used inside <GazeProvider>");
    spy.mockRestore();
  });
});

describe("useDwell", () => {
  it("completes a region after its dwell duration and delivers one dwell-complete event", async () => {
    render(
      <MockGazeProvider script={hold(0.1, 0.5, 0, 300)}>
        <DwellProbe regions={[LEFT_HALF]} />
      </MockGazeProvider>,
    );
    await waitFor(() => expect(screen.getByTestId("completed").textContent).toBe("left"));
    expect(screen.getByTestId("completions").textContent).toBe("1");
    expect(screen.getByTestId("progress").textContent).toBe("1.00");
  });

  it("shows partial progress and the active region mid-dwell", async () => {
    render(
      <MockGazeProvider script={hold(0.1, 0.5, 0, 100)} config={{ dwellDuration: 400 }}>
        <DwellProbe regions={[{ ...LEFT_HALF, dwellDuration: undefined }]} cooldown={500} />
      </MockGazeProvider>,
    );
    await waitFor(() => expect(screen.getByTestId("progress").textContent).toBe("0.25"));
    expect(screen.getByTestId("active").textContent).toBe("left");
    expect(screen.getByTestId("completed").textContent).toBe("none");
  });

  it("resets progress when gaze leaves the region before completion", async () => {
    const script = [...hold(0.1, 0.5, 0, 100), ...hold(0.95, 0.5, 150, 400)];
    render(
      <MockGazeProvider script={script} config={FAST_SMOOTHING_CONFIG}>
        <DwellProbe regions={[LEFT_HALF]} />
      </MockGazeProvider>,
    );
    await waitFor(() => expect(screen.getByTestId("peak").textContent).toBe("0.50"));
    expect(screen.getByTestId("progress").textContent).toBe("0.00");
    expect(screen.getByTestId("completed").textContent).toBe("none");
    expect(screen.getByTestId("completions").textContent).toBe("0");
  });
});

describe("useGazeControls", () => {
  it("switches to the mouse fallback and can stop and start again", async () => {
    function Controls() {
      const c = useGazeControls();
      return (
        <div>
          <span data-testid="source">{c.inputSource}</span>
          <span data-testid="error">{c.error ?? "none"}</span>
          <button type="button" onClick={() => void c.setInputSource("mouse")}>
            mouse
          </button>
          <button type="button" onClick={() => c.stop()}>
            stop
          </button>
          <button type="button" onClick={() => void c.start()}>
            start
          </button>
        </div>
      );
    }
    render(
      <MockGazeProvider script={[]}>
        <Controls />
      </MockGazeProvider>,
    );
    expect(screen.getByTestId("source").textContent).toBe("webcam");
    await act(async () => {
      fireEvent.click(screen.getByText("mouse"));
    });
    expect(screen.getByTestId("source").textContent).toBe("mouse");
    await act(async () => {
      fireEvent.click(screen.getByText("stop"));
      fireEvent.click(screen.getByText("start"));
    });
    expect(screen.getByTestId("error").textContent).toBe("none");
  });
});

describe("GazeProvider calibration overlay", () => {
  function CalibrationButton() {
    const c = useCalibration();
    return (
      <div>
        <span data-testid="cal-status">{c.status}</span>
        <button type="button" onClick={() => void c.start().catch(() => undefined)}>
          calibrate
        </button>
        <button type="button" onClick={() => c.reset()}>
          reset
        </button>
      </div>
    );
  }

  function renderWithFeed() {
    const mock = new MockGazeEstimator();
    const result = render(
      <GazeProvider
        runtimeOptions={{
          useCamera: false,
          createEstimator: () => mock,
          now: () => mock.lastTimestamp,
          calibration: {
            grid: [
              { x: 0.1, y: 0.1 },
              { x: 0.9, y: 0.1 },
              { x: 0.5, y: 0.9 },
            ],
            settleMs: 0,
            sampleMs: 100,
            minSamplesPerPoint: 1,
          },
        }}
      >
        <CalibrationButton />
      </GazeProvider>,
    );
    const feed = setInterval(() => mock.emit({ x: 0.5, y: 0.5, timestamp: mock.lastTimestamp + 5 }), 5);
    return { ...result, stop: () => clearInterval(feed) };
  }

  it("shows one dot at a time, then the quality result with recalibrate and continue", async () => {
    const { stop } = renderWithFeed();
    fireEvent.click(screen.getByText("calibrate"));
    expect(await screen.findByRole("dialog", { name: "Gaze calibration" })).toBeTruthy();
    expect(screen.getByText("Look at each dot as it appears")).toBeTruthy();
    expect(await screen.findByTestId("calibration-dot")).toBeTruthy();
    const quality = await screen.findByTestId("calibration-quality", {}, { timeout: 3000 });
    expect(quality.textContent).toMatch(/Calibration quality: (poor|acceptable|good)/);
    fireEvent.click(screen.getByText("Recalibrate"));
    await screen.findByTestId("calibration-dot", {}, { timeout: 3000 });
    await screen.findByTestId("calibration-quality", {}, { timeout: 3000 });
    fireEvent.click(screen.getByText("Continue"));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(screen.getByTestId("cal-status").textContent).toBe("complete");
    stop();
  });

  it("closes the overlay and returns to idle on reset()", async () => {
    const { stop } = renderWithFeed();
    fireEvent.click(screen.getByText("calibrate"));
    await screen.findByRole("dialog");
    fireEvent.click(screen.getByText("reset"));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(screen.getByTestId("cal-status").textContent).toBe("idle");
    stop();
  });

  it("does not open the overlay for the mouse fallback", async () => {
    render(
      <GazeProvider initialInputSource="mouse" autoStart runtimeOptions={{ createEstimator: () => new MockGazeEstimator() }}>
        <CalibrationButton />
        <GazeProbe />
      </GazeProvider>,
    );
    await act(async () => {
      fireEvent.click(screen.getByText("calibrate"));
    });
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.getByTestId("calibration").textContent).toBe("complete");
  });
});
