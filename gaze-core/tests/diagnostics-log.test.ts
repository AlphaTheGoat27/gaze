import { describe, expect, it, vi } from "vitest";
import { DiagnosticsLog, formatDiagnosticEntry } from "../src/diagnostics/diagnostics-log";

describe("DiagnosticsLog", () => {
  it("records entries in order and formats them as one line each", () => {
    let t = new Date(2026, 0, 2, 3, 4, 5, 67).getTime();
    const log = new DiagnosticsLog({ now: () => t });
    log.log("camera", "stream active", "1 track(s)");
    t += 1000;
    log.log("runtime", "error", "denied", "permission-denied");
    log.log("calibration", "point 1/9 started");
    expect(log.getEntries().map((e) => e.event)).toEqual(["stream active", "error", "point 1/9 started"]);
    expect(log.format().split("\n")).toEqual([
      "[03:04:05.067] camera: stream active - 1 track(s)",
      "[03:04:06.067] runtime: error (permission-denied) - denied",
      "[03:04:06.067] calibration: point 1/9 started",
    ]);
    expect(formatDiagnosticEntry({ time: 0, source: "camera", event: "x" })).toMatch(/camera: x$/);
  });

  it("keeps only the newest entries", () => {
    const log = new DiagnosticsLog({ max: 2 });
    log.log("camera", "a");
    log.log("camera", "b");
    log.log("camera", "c");
    expect(log.getEntries().map((e) => e.event)).toEqual(["b", "c"]);
  });

  it("notifies subscribers and onEntry, hands out a new snapshot per change, and stops after unsubscribe", () => {
    const onEntry = vi.fn();
    const log = new DiagnosticsLog({ onEntry });
    const listener = vi.fn();
    const off = log.subscribe(listener);
    const before = log.getEntries();
    expect(log.getEntries()).toBe(before);
    log.log("camera", "a");
    expect(log.getEntries()).not.toBe(before);
    expect(listener).toHaveBeenCalledTimes(1);
    expect(onEntry).toHaveBeenCalledTimes(1);
    off();
    log.clear();
    expect(listener).toHaveBeenCalledTimes(1);
    expect(log.getEntries()).toEqual([]);
    expect(log.format()).toBe("");
  });
});
