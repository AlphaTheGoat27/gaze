// @vitest-environment jsdom
import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { useGaze, useGazeControls } from "@gaze/core";
import { MockGazeProvider } from "@gaze/core/test-utils";

afterEach(cleanup);

function Probe() {
  const controls = useGazeControls();
  const gaze = useGaze();
  return (
    <div>
      <span data-testid="stability">{controls.config.stability}</span>
      <span data-testid="blink">{controls.blinkHold ? "on" : "off"}</span>
      <span data-testid="closed">{gaze.eyesClosed ? "yes" : "no"}</span>
      <span data-testid="ear">{gaze.eyeOpenness === null ? "none" : gaze.eyeOpenness.toFixed(2)}</span>
      <button type="button" onClick={() => controls.configure({ stability: "adaptive" })}>
        adaptive
      </button>
      <button type="button" onClick={() => controls.setBlinkHold(!controls.blinkHold)}>
        blink
      </button>
    </div>
  );
}

describe("stability and blink controls", () => {
  it("reports and changes the stability mode and blink hold", async () => {
    render(
      <MockGazeProvider script={[{ x: 0.5, y: 0.5, timestamp: 0 }]}>
        <Probe />
      </MockGazeProvider>,
    );
    expect(screen.getByTestId("stability").textContent).toBe("locked");
    expect(screen.getByTestId("blink").textContent).toBe("on");
    act(() => screen.getByText("adaptive").click());
    await waitFor(() => expect(screen.getByTestId("stability").textContent).toBe("adaptive"));
    act(() => screen.getByText("blink").click());
    await waitFor(() => expect(screen.getByTestId("blink").textContent).toBe("off"));
  });

  it("shows eyes closed from scripted eye openness", async () => {
    const script = [
      { x: 0.5, y: 0.5, timestamp: 0, eyeOpenness: 0.3 },
      { x: 0.5, y: 0.5, timestamp: 50, eyeOpenness: 0.05 },
      { x: 0.9, y: 0.9, timestamp: 150, eyeOpenness: 0.05 },
    ];
    render(
      <MockGazeProvider script={script}>
        <Probe />
      </MockGazeProvider>,
    );
    await waitFor(() => expect(screen.getByTestId("closed").textContent).toBe("yes"));
    expect(screen.getByTestId("ear").textContent).toBe("0.05");
  });
});
