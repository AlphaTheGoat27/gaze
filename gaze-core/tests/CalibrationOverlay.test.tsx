// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CalibrationOverlay, NoticeBanner, type CalibrationQuality, type CalibrationUiState } from "@gaze/core";

afterEach(cleanup);

const base: CalibrationUiState = {
  status: "idle",
  phase: "idle",
  quality: null,
  point: null,
  pointIndex: 0,
  totalPoints: 9,
  result: null,
  message: null,
  failure: null,
};

function renderOverlay(state: Partial<CalibrationUiState>, withCancel = false) {
  const onRecalibrate = vi.fn();
  const onClose = vi.fn();
  const onCancel = vi.fn();
  render(<CalibrationOverlay state={{ ...base, ...state }} onRecalibrate={onRecalibrate} onClose={onClose} onCancel={withCancel ? onCancel : undefined} />);
  return { onRecalibrate, onClose, onCancel };
}

describe("CalibrationOverlay", () => {
  it("shows the instruction and the current dot with its position while running", () => {
    renderOverlay({ status: "running", point: { x: 0.9, y: 0.1 }, pointIndex: 2 });
    expect(screen.getByRole("dialog", { name: "Gaze calibration" })).toBeTruthy();
    expect(screen.getByText("Look at each dot as it appears")).toBeTruthy();
    expect(screen.getByText("Point 3 of 9")).toBeTruthy();
    const dot = screen.getByTestId("calibration-dot");
    expect(dot.style.left).toBe("90%");
    expect(dot.style.top).toBe("10%");
    expect(screen.queryByText("Recalibrate")).toBeNull();
  });

  it.each<[CalibrationQuality, string]>([
    ["good", "rgb(79, 247, 154)"],
    ["acceptable", "rgb(247, 201, 79)"],
    ["poor", "rgb(247, 79, 79)"],
  ])("shows %s quality in its colour with recalibrate and continue", (quality: CalibrationQuality, color: string) => {
    const { onRecalibrate, onClose } = renderOverlay({ status: "complete", quality, result: { quality, timestamp: 1 } });
    const text = screen.getByTestId("calibration-quality");
    expect(text.textContent).toBe(`Calibration quality: ${quality}`);
    expect(text.style.color).toBe(color);
    fireEvent.click(screen.getByText("Recalibrate"));
    fireEvent.click(screen.getByText("Continue"));
    expect(onRecalibrate).toHaveBeenCalledTimes(1);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("shows the failure reason and fix with Retry and Cancel instead of disappearing", () => {
    const failure = { code: "no-face" as const, message: "We can't see your face. Check lighting and that your camera isn't covered.", hint: "Sit facing the camera in good light, then press Retry." };
    const { onRecalibrate, onClose } = renderOverlay({ status: "failed", phase: "failed", failure, message: failure.message });
    expect(screen.getByRole("alert").textContent).toContain("We can't see your face");
    expect(screen.getByText(failure.hint)).toBeTruthy();
    fireEvent.click(screen.getByText("Retry"));
    fireEvent.click(screen.getByText("Cancel"));
    expect(onRecalibrate).toHaveBeenCalledTimes(1);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("still explains a failed calibration when no reason was recorded", () => {
    renderOverlay({ status: "failed", phase: "failed" });
    expect(screen.getByRole("alert").textContent).toContain("Calibration failed");
    expect(screen.getByText("Retry")).toBeTruthy();
  });

  it("says it is starting the camera, with a Cancel button and no dot", () => {
    const { onCancel } = renderOverlay({ status: "running", phase: "starting-camera", message: "Starting camera..." }, true);
    expect(screen.getByTestId("calibration-message").textContent).toBe("Starting camera...");
    expect(screen.queryByTestId("calibration-dot")).toBeNull();
    fireEvent.click(screen.getByText("Cancel"));
    expect(onCancel).toHaveBeenCalledTimes(1);
  });

  it("says it is looking for the face before the first dot", () => {
    renderOverlay({ status: "running", phase: "waiting-for-face", message: "Looking for your face..." });
    expect(screen.getByTestId("calibration-message").textContent).toBe("Looking for your face...");
    expect(screen.queryByTestId("calibration-dot")).toBeNull();
  });

  it("keeps the dot and shows a message while paused because the face was lost", () => {
    const { onClose } = renderOverlay({ status: "running", phase: "paused", point: { x: 0.5, y: 0.5 }, message: "We lost sight of your face. Look at the camera and calibration will continue." });
    expect(screen.getByTestId("calibration-dot")).toBeTruthy();
    expect(screen.getByRole("status").textContent).toContain("We lost sight of your face");
    fireEvent.click(screen.getByText("Cancel"));
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});

describe("NoticeBanner", () => {
  it("shows the message, the fix and a Try again button", () => {
    const onAction = vi.fn();
    render(<NoticeBanner message="No camera found." hint="Plug in a webcam." actionLabel="Try again" onAction={onAction} />);
    expect(screen.getByRole("alert").textContent).toContain("No camera found.");
    expect(screen.getByText("Plug in a webcam.")).toBeTruthy();
    fireEvent.click(screen.getByText("Try again"));
    expect(onAction).toHaveBeenCalledTimes(1);
  });

  it("uses a polite status role for warnings and omits buttons without handlers", () => {
    render(<NoticeBanner tone="warning" message="Careful" actionLabel="Go" />);
    expect(screen.getByRole("status")).toBeTruthy();
    expect(screen.queryByText("Go")).toBeNull();
  });
});