// @vitest-environment jsdom
import { cleanup, render } from "@testing-library/react";
import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { FAST_SMOOTHING_CONFIG, MockGazeProvider, type MockGazeScript } from "@gaze/core/test-utils";
import { JUDGE_DWELL_MS } from "../game/judge-config";
import { useDangerRegions } from "../hooks/useDangerRegions";
import { getScenario } from "../scenarios";
import type { JudgeObject } from "../src/app/types";

afterEach(cleanup);

const scenario = getScenario("airport");
if (!scenario) throw new Error("airport scenario missing");
// jsdom viewport is 1024 x 768. The scenario fills it exactly, so region and viewport coordinates match.
const RECT = { left: 0, top: 0, width: 1024, height: 768 };
const CONFIG = { ...FAST_SMOOTHING_CONFIG, dwellDuration: JUDGE_DWELL_MS };

function centre(id: string): { x: number; y: number } {
  const o = scenario?.objects.find((obj: JudgeObject) => obj.id === id);
  if (!o) throw new Error(`no object ${id}`);
  return { x: o.region.x + o.region.width / 2, y: o.region.y + o.region.height / 2 };
}

function hold(id: string, from: number, to: number, step = 50): MockGazeScript[] {
  const c = centre(id);
  const out: MockGazeScript[] = [];
  for (let t = from; t <= to; t += step) out.push({ x: c.x, y: c.y, timestamp: t });
  return out;
}

function Probe() {
  const [detected, setDetected] = useState<string[]>([]);
  const { progress, activeRegionId } = useDangerRegions(scenario as NonNullable<typeof scenario>, RECT, true, detected, (id) =>
    setDetected((d) => [...d, id]),
  );
  const peak = Math.max(0, ...Object.values(progress));
  return (
    <div>
      <span data-testid="detected">{detected.join(",") || "none"}</span>
      <span data-testid="active">{activeRegionId ?? "none"}</span>
      <span data-testid="progress">{peak.toFixed(2)}</span>
    </div>
  );
}

function run(script: MockGazeScript[]): (id: string) => string {
  const { getByTestId } = render(
    <MockGazeProvider script={script} config={CONFIG}>
      <Probe />
    </MockGazeProvider>,
  );
  return (id) => getByTestId(id).textContent ?? "";
}

describe("useDangerRegions", () => {
  it("detects a danger after 800 ms of dwell, once", async () => {
    const text = run(hold("unattended-red-bag", 0, 1600));
    await vi.waitFor(() => expect(text("detected")).toBe("unattended-red-bag"));
  });

  it("does not detect when the gaze leaves before 800 ms", async () => {
    const text = run([...hold("unattended-red-bag", 0, 500), ...hold("security-officer", 900, 2000)]);
    await vi.waitFor(() => expect(text("active")).toBe("none"));
    expect(text("detected")).toBe("none");
  });

  it("never rings or scores a safe object, however long it is looked at", async () => {
    const text = run(hold("security-officer", 0, 3000));
    await vi.waitFor(() => expect(text("active")).toBe("none"));
    expect(text("progress")).toBe("0.00");
    expect(text("detected")).toBe("none");
  });

  it("clears the progress when tracking is lost", async () => {
    const text = run(hold("unattended-red-bag", 0, 500));
    await vi.waitFor(() => expect(Number(text("progress"))).toBeGreaterThan(0));
    // no more samples: core reports gaze:lost after its tracking timeout, and the regions are cleared
    await vi.waitFor(() => expect(text("progress")).toBe("0.00"), { timeout: 3000 });
    expect(text("detected")).toBe("none");
  });
});