// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { GAZE_TUNING_STORAGE_KEY, GazeTuningPanel, useGazeControls, useGazeTuning, type GazeTuningStorage } from "@gaze/core";
import { MockGazeProvider } from "@gaze/core/test-utils";

afterEach(cleanup);

function memoryStorage(initial: Record<string, string> = {}): GazeTuningStorage & { data: Map<string, string> } {
  const data = new Map(Object.entries(initial));
  return {
    data,
    getItem: (k) => data.get(k) ?? null,
    setItem: (k, v) => {
      data.set(k, v);
    },
    removeItem: (k) => {
      data.delete(k);
    },
  };
}

/** Shows what the running engine actually uses. */
function EngineProbe() {
  const { config, blinkHold, headCompensation } = useGazeControls();
  return (
    <div>
      <span data-testid="minCutoff">{config.minCutoff}</span>
      <span data-testid="beta">{config.beta}</span>
      <span data-testid="dCutoff">{config.dCutoff}</span>
      <span data-testid="blink">{blinkHold ? "on" : "off"}</span>
      <span data-testid="head">{headCompensation ? "on" : "off"}</span>
      <span data-testid="eye">{config.eyeMode}</span>
    </div>
  );
}

function renderPanel(storage: GazeTuningStorage | null, defaultOpen = true) {
  return render(
    <MockGazeProvider script={[]}>
      <GazeTuningPanel defaultOpen={defaultOpen} storage={storage} />
      <EngineProbe />
    </MockGazeProvider>,
  );
}

describe("GazeTuningPanel", () => {
  it("starts collapsed and opens from its toggle button", () => {
    renderPanel(memoryStorage(), false);
    const toggle = screen.getByRole("button", { name: "Eye tracking settings" });
    expect(toggle.getAttribute("aria-expanded")).toBe("false");
    expect(screen.queryByRole("slider", { name: "Steadiness" })).toBeNull();
    fireEvent.click(toggle);
    expect(screen.getByRole("button", { name: "Close settings" }).getAttribute("aria-expanded")).toBe("true");
    expect(screen.getByRole("slider", { name: "Steadiness" })).toBeTruthy();
  });

  it("shows plain-language labels, helper text and the technical names as secondary text", () => {
    renderPanel(memoryStorage());
    expect(screen.getByRole("slider", { name: "Steadiness" })).toBeTruthy();
    expect(screen.getByRole("slider", { name: "Catch-up speed" })).toBeTruthy();
    expect(screen.getByRole("checkbox", { name: "Hold pointer when eyes close" })).toBeTruthy();
    expect(screen.getByRole("checkbox", { name: "Follow head movement" })).toBeTruthy();
    expect(screen.getByText("More responsive")).toBeTruthy();
    expect(screen.getByText("More steady")).toBeTruthy();
    expect(screen.getByText(/holds the pointer still when you look at one spot/)).toBeTruthy();
    expect(screen.getByText("minCutoff 0.40 Hz")).toBeTruthy();
    expect(screen.getByText("beta 1.50")).toBeTruthy();
    expect(screen.getByText("Advanced")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Reset to defaults" })).toBeTruthy();
  });

  it("shows the defaults in the middle of each slider with the value next to it", () => {
    renderPanel(memoryStorage());
    const steadiness = screen.getByRole("slider", { name: "Steadiness" }) as HTMLInputElement;
    expect(steadiness.value).toBe("50");
    expect(steadiness.getAttribute("aria-valuetext")).toContain("More responsive to More steady");
    expect((screen.getByRole("slider", { name: "Catch-up speed" }) as HTMLInputElement).value).toBe("50");
    expect(screen.getAllByText("50").length).toBeGreaterThanOrEqual(2);
    expect((screen.getByRole("button", { name: "Reset to defaults" }) as HTMLButtonElement).disabled).toBe(true);
  });

  it("moving Steadiness right lowers minCutoff live and saves it", async () => {
    const storage = memoryStorage();
    renderPanel(storage);
    fireEvent.change(screen.getByRole("slider", { name: "Steadiness" }), { target: { value: "100" } });
    await waitFor(() => expect(screen.getByTestId("minCutoff").textContent).toBe("0.1"));
    expect(screen.getByText("minCutoff 0.10 Hz")).toBeTruthy();
    expect(JSON.parse(storage.data.get(GAZE_TUNING_STORAGE_KEY) ?? "{}")).toMatchObject({ minCutoff: 0.1, beta: 1.5 });
  });

  it("moving Catch-up speed right raises beta", async () => {
    renderPanel(memoryStorage());
    fireEvent.change(screen.getByRole("slider", { name: "Catch-up speed" }), { target: { value: "100" } });
    await waitFor(() => expect(screen.getByTestId("beta").textContent).toBe("15"));
  });

  it("changes the advanced movement-detection value (dCutoff)", async () => {
    renderPanel(memoryStorage());
    fireEvent.change(screen.getByLabelText("Movement detection"), { target: { value: "0" } });
    await waitFor(() => expect(screen.getByTestId("dCutoff").textContent).toBe("0.2"));
  });

  it("turns blink hold and head compensation off", async () => {
    const storage = memoryStorage();
    renderPanel(storage);
    fireEvent.click(screen.getByRole("checkbox", { name: "Hold pointer when eyes close" }));
    await waitFor(() => expect(screen.getByTestId("blink").textContent).toBe("off"));
    fireEvent.click(screen.getByRole("checkbox", { name: "Follow head movement" }));
    await waitFor(() => expect(screen.getByTestId("head").textContent).toBe("off"));
    expect(JSON.parse(storage.data.get(GAZE_TUNING_STORAGE_KEY) ?? "{}")).toMatchObject({ blinkHold: false, headCompensation: false });
  });

  it("Reset to defaults restores the adaptive defaults and clears the saved copy", async () => {
    const storage = memoryStorage();
    renderPanel(storage);
    fireEvent.change(screen.getByRole("slider", { name: "Steadiness" }), { target: { value: "90" } });
    await waitFor(() => expect(screen.getByTestId("minCutoff").textContent).not.toBe("0.4"));
    fireEvent.click(screen.getByRole("checkbox", { name: "Hold pointer when eyes close" }));
    await waitFor(() => expect(screen.getByTestId("blink").textContent).toBe("off"));
    const reset = screen.getByRole("button", { name: "Reset to defaults" }) as HTMLButtonElement;
    expect(reset.disabled).toBe(false);
    fireEvent.click(reset);
    await waitFor(() => expect(screen.getByTestId("minCutoff").textContent).toBe("0.4"));
    expect(screen.getByTestId("beta").textContent).toBe("1.5");
    expect(screen.getByTestId("blink").textContent).toBe("on");
    expect(storage.data.has(GAZE_TUNING_STORAGE_KEY)).toBe(false);
  });

  it("restores saved settings on load", async () => {
    const storage = memoryStorage({ [GAZE_TUNING_STORAGE_KEY]: JSON.stringify({ minCutoff: 0.2, beta: 3, blinkHold: false }) });
    renderPanel(storage);
    await waitFor(() => expect(screen.getByTestId("minCutoff").textContent).toBe("0.2"));
    expect(screen.getByTestId("beta").textContent).toBe("3");
    expect(screen.getByTestId("blink").textContent).toBe("off");
    expect(screen.getByTestId("head").textContent).toBe("on");
    expect((screen.getByRole("checkbox", { name: "Hold pointer when eyes close" }) as HTMLInputElement).checked).toBe(false);
  });

  it("offers the eye to follow in plain language, with Automatic selected by default", () => {
    renderPanel(memoryStorage());
    expect(screen.getByRole("group", { name: "Eye to follow" })).toBeTruthy();
    const names = ["Automatic (best eye)", "Both eyes", "Left eye only", "Right eye only"];
    for (const name of names) expect(screen.getByRole("radio", { name })).toBeTruthy();
    expect((screen.getByRole("radio", { name: "Automatic (best eye)" }) as HTMLInputElement).checked).toBe(true);
    expect(screen.getByText(/If the pointer is hard to control, try following just one eye/)).toBeTruthy();
    expect(screen.getByTestId("eye").textContent).toBe("auto");
  });

  it("choosing an eye applies live to the running engine and is saved with the other settings", async () => {
    const storage = memoryStorage();
    renderPanel(storage);
    fireEvent.click(screen.getByRole("radio", { name: "Left eye only" }));
    await waitFor(() => expect(screen.getByTestId("eye").textContent).toBe("left"));
    expect((screen.getByRole("radio", { name: "Left eye only" }) as HTMLInputElement).checked).toBe(true);
    expect(JSON.parse(storage.data.get(GAZE_TUNING_STORAGE_KEY) ?? "{}")).toMatchObject({ eyeMode: "left", minCutoff: 0.4 });
    fireEvent.click(screen.getByRole("radio", { name: "Right eye only" }));
    await waitFor(() => expect(screen.getByTestId("eye").textContent).toBe("right"));
    fireEvent.click(screen.getByRole("radio", { name: "Both eyes" }));
    await waitFor(() => expect(screen.getByTestId("eye").textContent).toBe("both"));
  });

  it("restores a saved eye choice on load, and Reset returns to Automatic", async () => {
    const storage = memoryStorage({ [GAZE_TUNING_STORAGE_KEY]: JSON.stringify({ eyeMode: "right" }) });
    renderPanel(storage);
    await waitFor(() => expect(screen.getByTestId("eye").textContent).toBe("right"));
    expect((screen.getByRole("radio", { name: "Right eye only" }) as HTMLInputElement).checked).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "Reset to defaults" }));
    await waitFor(() => expect(screen.getByTestId("eye").textContent).toBe("auto"));
    expect(storage.data.has(GAZE_TUNING_STORAGE_KEY)).toBe(false);
  });

  it("calls onOpenChange and follows a controlled open prop", () => {
    const seen: boolean[] = [];
    render(
      <MockGazeProvider script={[]}>
        <GazeTuningPanel open storage={null} onOpenChange={(o) => seen.push(o)} side="left" />
      </MockGazeProvider>,
    );
    fireEvent.click(screen.getByRole("button", { name: "Close settings" }));
    expect(seen).toEqual([false]);
    expect(screen.getByRole("slider", { name: "Steadiness" })).toBeTruthy();
  });
});

describe("useGazeTuning", () => {
  function Probe() {
    const t = useGazeTuning({ persist: false });
    return (
      <div>
        <span data-testid="settings">{JSON.stringify(t.settings)}</span>
        <span data-testid="default">{t.isDefault ? "yes" : "no"}</span>
        <button type="button" onClick={() => t.update({ minCutoff: 99, beta: 2 })}>
          update
        </button>
        <button type="button" onClick={() => t.reset()}>
          reset
        </button>
      </div>
    );
  }

  it("clamps out-of-range updates, reports isDefault and resets", async () => {
    render(
      <MockGazeProvider script={[]}>
        <Probe />
      </MockGazeProvider>,
    );
    expect(screen.getByTestId("default").textContent).toBe("yes");
    act(() => screen.getByText("update").click());
    await waitFor(() => expect(JSON.parse(screen.getByTestId("settings").textContent ?? "{}")).toMatchObject({ minCutoff: 3, beta: 2 }));
    expect(screen.getByTestId("default").textContent).toBe("no");
    act(() => screen.getByText("reset").click());
    await waitFor(() => expect(screen.getByTestId("default").textContent).toBe("yes"));
  });
});

/** Shows the pointer-hold settings the running engine uses. */
function HoldProbe() {
  const { config } = useGazeControls();
  return (
    <div>
      <span data-testid="hold">{config.holdPointer ? "on" : "off"}</span>
      <span data-testid="strength">{config.holdStrength}</span>
      <span data-testid="snap">{config.snapToObjects ? "on" : "off"}</span>
    </div>
  );
}

function renderWithHold(storage: GazeTuningStorage | null) {
  return render(
    <MockGazeProvider script={[]}>
      <GazeTuningPanel defaultOpen storage={storage} />
      <HoldProbe />
    </MockGazeProvider>,
  );
}

describe("GazeTuningPanel locking on", () => {
  it("shows the hold controls in plain language, on by default at medium strength", () => {
    renderWithHold(memoryStorage());
    expect((screen.getByRole("checkbox", { name: "Hold the pointer still when I stare" }) as HTMLInputElement).checked).toBe(true);
    expect((screen.getByRole("checkbox", { name: "Snap to objects" }) as HTMLInputElement).checked).toBe(true);
    const strength = screen.getByRole("slider", { name: "Hold strength" }) as HTMLInputElement;
    expect(strength.value).toBe("50");
    expect(strength.getAttribute("aria-valuetext")).toContain("Light to Strong");
  });

  it("applies the hold controls live and saves them under gaze:tuning", async () => {
    const storage = memoryStorage();
    renderWithHold(storage);
    fireEvent.click(screen.getByRole("checkbox", { name: "Hold the pointer still when I stare" }));
    await waitFor(() => expect(screen.getByTestId("hold").textContent).toBe("off"));
    fireEvent.change(screen.getByRole("slider", { name: "Hold strength" }), { target: { value: "80" } });
    await waitFor(() => expect(screen.getByTestId("strength").textContent).toBe("0.8"));
    fireEvent.click(screen.getByRole("checkbox", { name: "Snap to objects" }));
    await waitFor(() => expect(screen.getByTestId("snap").textContent).toBe("off"));
    expect(JSON.parse(storage.data.get(GAZE_TUNING_STORAGE_KEY) ?? "{}")).toMatchObject({ holdPointer: false, holdStrength: 0.8, snapToObjects: false });
  });

  it("restores saved hold settings on load", async () => {
    const storage = memoryStorage({ [GAZE_TUNING_STORAGE_KEY]: JSON.stringify({ holdPointer: false, holdStrength: 0.2 }) });
    renderWithHold(storage);
    await waitFor(() => expect(screen.getByTestId("hold").textContent).toBe("off"));
    expect(screen.getByTestId("strength").textContent).toBe("0.2");
    expect(screen.getByTestId("snap").textContent).toBe("on");
  });
});
