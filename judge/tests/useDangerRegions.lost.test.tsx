// @vitest-environment jsdom
import { act, renderHook } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { DwellRegion } from "@gaze/core";

// Stand-ins for the core hooks, so the test can raise gaze:lost and gaze:restored directly and see which
// regions JUDGE registers. Timing and dwell math stay in core and are covered by its own tests.
type Handler = (payload: unknown) => void;
const handlers = new Map<string, Set<Handler>>();
const registered: DwellRegion[][] = [];
const emit = (event: string, payload: unknown = {}): void => handlers.get(event)?.forEach((h) => h(payload));
const events = {
  on: (event: string, handler: Handler) => {
    const set = handlers.get(event) ?? new Set<Handler>();
    set.add(handler);
    handlers.set(event, set);
    return () => set.delete(handler);
  },
};

vi.mock("@gaze/core", () => ({
  useGazeEvents: () => events,
  useDwell: (regions: DwellRegion[]) => {
    registered.push(regions);
    const first = regions[0];
    return { progress: first ? { [first.id]: 0.6 } : {}, activeRegionId: first?.id ?? null, completedRegionId: null };
  },
}));

const { useDangerRegions } = await import("../hooks/useDangerRegions");
const { getScenario } = await import("../scenarios");
const scenario = getScenario("airport");
if (!scenario) throw new Error("airport scenario missing");
const RECT = { left: 0, top: 0, width: 1000, height: 500 };
const last = (): string[] => (registered[registered.length - 1] ?? []).map((r) => r.id);

describe("useDangerRegions (tracking loss and detection bookkeeping)", () => {
  it("registers only undetected dangers, never safe objects", () => {
    const { rerender } = renderHook(({ detected }) => useDangerRegions(scenario, RECT, true, detected, () => undefined), {
      initialProps: { detected: [] as string[] },
    });
    expect(last()).toEqual(["unattended-red-bag", "red-alert-light"]);
    rerender({ detected: ["unattended-red-bag"] });
    expect(last()).toEqual(["red-alert-light"]);
  });

  it("clears every region and the progress while tracking is lost, and brings them back on restore", () => {
    const { result } = renderHook(() => useDangerRegions(scenario, RECT, true, [], () => undefined));
    expect(result.current.activeRegionId).toBe("unattended-red-bag");
    act(() => emit("gaze:lost"));
    expect(last()).toEqual([]);
    expect(result.current.progress).toEqual({});
    expect(result.current.activeRegionId).toBeNull();
    act(() => emit("gaze:restored"));
    expect(last()).toEqual(["unattended-red-bag", "red-alert-light"]);
  });

  it("registers nothing when disabled or before the layout is known", () => {
    renderHook(() => useDangerRegions(scenario, null, true, [], () => undefined));
    expect(last()).toEqual([]);
    renderHook(() => useDangerRegions(scenario, RECT, false, [], () => undefined));
    expect(last()).toEqual([]);
  });

  it("reports a completed dwell only for its own regions", () => {
    const onDetect = vi.fn();
    renderHook(() => useDangerRegions(scenario, RECT, true, [], onDetect));
    act(() => emit("gaze:dwell-complete", { regionId: "red-alert-light" }));
    act(() => emit("gaze:dwell-complete", { regionId: "security-officer" }));
    expect(onDetect.mock.calls).toEqual([["red-alert-light"]]);
  });
});