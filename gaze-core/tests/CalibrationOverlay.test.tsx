// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CalibrationOverlay, type CalibrationQuality, type CalibrationUiState } from "@gaze/core";

afterEach(cleanup);

const base: CalibrationUiState = { status: "idle", quality: null, point: null, pointIndex: 0, totalPoints: 9, result: null };

function renderOverlay(state: Partial<CalibrationUiState>) {
  const onRecalibrate = vi.fn();
  const onClose = vi.fn();
  render(<CalibrationOverlay state={{ ...base, ...state }} onRecalibrate={onRecalibrate} onClose={onClose} />);
  return { onRecalibrate, onClose };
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

  it("offers a retry after a failed calibration", () => {
    const { onRecalibrate, onClose } = renderOverlay({ status: "failed" });
    expect(screen.getByText(/Calibration failed/)).toBeTruthy();
    fireEvent.click(screen.getByText("Recalibrate"));
    fireEvent.click(screen.getByText("Close"));
    expect(onRecalibrate).toHaveBeenCalledTimes(1);
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
