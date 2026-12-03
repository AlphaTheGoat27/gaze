// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { GazeProvider, useCalibration, useDiagnostics, useGaze, useGazeControls } from "@gaze/core";
import { MockGazeEstimator } from "@gaze/core/test-utils";

afterEach(cleanup);

function Controls() {
  const c = useCalibration();
  const controls = useGazeControls();
  const gaze = useGaze();
  const d = useDiagnostics();
  return (
    <div>
      <span data-testid="phase">{c.phase}</span>
      <span data-testid="camera-error">{gaze.cameraError?.code ?? "none"}</span>
      <pre data-testid="log">{d.text}</pre>
      <button type="button" onClick={() => void c.start().catch(() => undefined)}>
        calibrate
      </button>
      <button type="button" onClick={() => void controls.start()}>
        start
      </button>
    </div>
  );
}

describe("GazeProvider when calibration fails", () => {
  it("keeps the overlay open with the reason, Retry and Cancel (no silent disappearance after one dot)", async () => {
    const mock = new MockGazeEstimator();
    render(
      <GazeProvider
        runtimeOptions={{
          useCamera: false,
          createEstimator: () => mock,
          calibration: { grid: [{ x: 0.1, y: 0.1 }, { x: 0.9, y: 0.9 }], settleMs: 0, sampleMs: 50, minSamplesPerPoint: 5, maxExtraMsPerPoint: 0 },
        }}
      >
        <Controls />
      </GazeProvider>,
    );
    fireEvent.click(screen.getByText("calibrate"));
    const alert = await screen.findByRole("alert", {}, { timeout: 3000 });
    expect(alert.textContent).toContain("Too few gaze samples at point 1");
    expect(screen.getByRole("dialog", { name: "Gaze calibration" })).toBeTruthy();
    expect(screen.getByText("Retry")).toBeTruthy();
    fireEvent.click(screen.getByText("Cancel"));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(screen.getByTestId("phase").textContent).toBe("idle");
  });

  it("shows camera problems and writes them to the diagnostics log", async () => {
    const denied = Object.assign(new Error("denied"), { name: "NotAllowedError" });
    const getUserMedia = vi.fn().mockRejectedValue(denied);
    const { CameraManager } = await import("../src/camera/camera-manager");
    render(
      <GazeProvider runtimeOptions={{ camera: new CameraManager({ getUserMedia }) }}>
        <Controls />
      </GazeProvider>,
    );
    fireEvent.click(screen.getByText("start"));
    await waitFor(() => expect(screen.getByTestId("camera-error").textContent).toBe("permission-denied"));
    expect(screen.getByTestId("log").textContent).toContain("camera failed");
  });
});
