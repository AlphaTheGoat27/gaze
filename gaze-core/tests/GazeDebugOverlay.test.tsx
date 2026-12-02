// @vitest-environment jsdom
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { GazeDebugOverlay, useDwell } from "@gaze/core";
import { MockGazeProvider } from "@gaze/core/test-utils";

afterEach(cleanup);

function Region() {
  useDwell([{ id: "box", x: 0, y: 0, width: 1024, height: 768, dwellDuration: 1000 }]);
  return null;
}

describe("GazeDebugOverlay", () => {
  it("shows status only, and no cursor, before gaze arrives", () => {
    render(
      <MockGazeProvider script={[]}>
        <GazeDebugOverlay />
      </MockGazeProvider>,
    );
    expect(screen.getByTestId("gaze-debug-panel").textContent).toContain("tracking: no");
    expect(screen.queryByTestId("gaze-debug-cursor")).toBeNull();
  });

  it("shows the cursor at the gaze position plus camera, calibration, confidence and dwell", async () => {
    render(
      <MockGazeProvider
        script={[
          { x: 0.5, y: 0.25, timestamp: 0, confidence: 0.8 },
          { x: 0.5, y: 0.25, timestamp: 200, confidence: 0.8 },
        ]}
      >
        <Region />
        <GazeDebugOverlay />
      </MockGazeProvider>,
    );
    const cursor = await screen.findByTestId("gaze-debug-cursor");
    expect(cursor.style.transform).toBe("translate(512px, 192px)");
    const panel = screen.getByTestId("gaze-debug-panel").textContent ?? "";
    expect(panel).toContain("camera: active");
    expect(panel).toContain("calibration: complete (good)");
    expect(panel).toContain("confidence: 0.80");
    expect(panel).toContain("tracking: yes");
    await waitFor(() => expect(screen.getByTestId("gaze-debug-panel").textContent).toContain("dwell box: 20%"));
  });
});
