// @vitest-environment jsdom
import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { CalibrationOverlay, useGazeControls, useHeadPose, type CalibrationUiState } from "@gaze/core";
import { MockGazeProvider } from "@gaze/core/test-utils";

afterEach(cleanup);

const POSE = { x: 0.5, y: 0.4, scale: 0.1, yaw: 0, pitch: 0, roll: 0 };

function Probe() {
  const head = useHeadPose();
  const controls = useGazeControls();
  return (
    <div>
      <span data-testid="pose-x">{head.pose ? head.pose.x.toFixed(2) : "none"}</span>
      <span data-testid="enabled">{controls.headCompensation ? "on" : "off"}</span>
      <button type="button" onClick={() => controls.setHeadCompensation(!controls.headCompensation)}>
        toggle
      </button>
      <button type="button" onClick={() => void controls.recenter().catch(() => undefined)}>
        recenter
      </button>
    </div>
  );
}

describe("useHeadPose and head controls", () => {
  it("shows the live pose from scripted samples", async () => {
    render(
      <MockGazeProvider script={[{ x: 0.5, y: 0.5, timestamp: 0, pose: { ...POSE, x: 0.62 } }]}>
        <Probe />
      </MockGazeProvider>,
    );
    await waitFor(() => expect(screen.getByTestId("pose-x").textContent).toBe("0.62"));
  });

  it("toggles head compensation from the controls", async () => {
    render(
      <MockGazeProvider script={[{ x: 0.5, y: 0.5, timestamp: 0 }]}>
        <Probe />
      </MockGazeProvider>,
    );
    expect(screen.getByTestId("enabled").textContent).toBe("on");
    act(() => screen.getByText("toggle").click());
    await waitFor(() => expect(screen.getByTestId("enabled").textContent).toBe("off"));
  });

  it("recenter from the controls is safe to call", async () => {
    render(
      <MockGazeProvider script={[{ x: 0.5, y: 0.5, timestamp: 0 }]}>
        <Probe />
      </MockGazeProvider>,
    );
    act(() => screen.getByText("recenter").click());
    expect(screen.getByTestId("enabled").textContent).toBe("on");
  });
});

const running: CalibrationUiState = {
  status: "running",
  phase: "collecting",
  quality: null,
  point: { x: 0.5, y: 0.5 },
  pointIndex: 0,
  totalPoints: 9,
  result: null,
  message: null,
  failure: null,
};

describe("CalibrationOverlay head hint", () => {
  it("asks the user to move their head a little by default", () => {
    render(<CalibrationOverlay state={running} onRecalibrate={() => undefined} onClose={() => undefined} />);
    expect(screen.getByTestId("calibration-head-hint")).toBeTruthy();
  });

  it("can hide the hint", () => {
    render(<CalibrationOverlay state={running} onRecalibrate={() => undefined} onClose={() => undefined} headMovementHint={false} />);
    expect(screen.queryByTestId("calibration-head-hint")).toBeNull();
  });
});