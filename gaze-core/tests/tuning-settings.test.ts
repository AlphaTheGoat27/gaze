import { describe, expect, it } from "vitest";
import { GAZE_CONFIG_LIMITS, sanitizeGazeConfig } from "../src/processor/sanitize-config";
import {
  betaFromCatchUp,
  catchUpFromBeta,
  clearGazeTuning,
  dCutoffFromMovementDetection,
  DEFAULT_GAZE_TUNING,
  defaultTuningStorage,
  GAZE_TUNING_SLIDER_RANGES,
  GAZE_TUNING_STORAGE_KEY,
  isDefaultGazeTuning,
  loadGazeTuning,
  minCutoffFromSteadiness,
  movementDetectionFromDCutoff,
  sanitizeGazeTuning,
  saveGazeTuning,
  steadinessFromMinCutoff,
  type GazeTuningStorage,
} from "../src/tuning/tuning-settings";
import { DEFAULT_GAZE_CONFIG } from "../src/types";

/** In-memory stand-in for window.localStorage. */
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

const throwing: GazeTuningStorage = {
  getItem: () => {
    throw new Error("blocked");
  },
  setItem: () => {
    throw new Error("full");
  },
  removeItem: () => {
    throw new Error("blocked");
  },
};

describe("tuning defaults", () => {
  it("are exactly the adaptive defaults", () => {
    expect(DEFAULT_GAZE_TUNING).toEqual({
      minCutoff: 0.4,
      beta: 1.5,
      dCutoff: 1,
      blinkHold: true,
      headCompensation: true,
      eyeMode: "auto",
      holdPointer: true,
      holdStrength: 0.5,
      snapToObjects: true,
    });
    expect(DEFAULT_GAZE_TUNING.minCutoff).toBe(DEFAULT_GAZE_CONFIG.minCutoff);
    expect(DEFAULT_GAZE_TUNING.beta).toBe(DEFAULT_GAZE_CONFIG.beta);
    expect(DEFAULT_GAZE_TUNING.dCutoff).toBe(DEFAULT_GAZE_CONFIG.dCutoff);
    expect(isDefaultGazeTuning({ ...DEFAULT_GAZE_TUNING })).toBe(true);
    expect(isDefaultGazeTuning({ ...DEFAULT_GAZE_TUNING, blinkHold: false })).toBe(false);
  });

  it("sit in the middle of each slider", () => {
    expect(steadinessFromMinCutoff(DEFAULT_GAZE_TUNING.minCutoff)).toBeCloseTo(50, 5);
    expect(catchUpFromBeta(DEFAULT_GAZE_TUNING.beta)).toBeCloseTo(50, 5);
    expect(movementDetectionFromDCutoff(DEFAULT_GAZE_TUNING.dCutoff)).toBeCloseTo(50, 5);
  });
});

describe("steadiness slider (minCutoff)", () => {
  it("is inverted: moving right lowers minCutoff, which is steadier", () => {
    const left = minCutoffFromSteadiness(0);
    const mid = minCutoffFromSteadiness(50);
    const right = minCutoffFromSteadiness(100);
    expect(left).toBeCloseTo(GAZE_TUNING_SLIDER_RANGES.steadiness.max, 3);
    expect(mid).toBeCloseTo(0.4, 3);
    expect(right).toBeCloseTo(GAZE_TUNING_SLIDER_RANGES.steadiness.min, 3);
    expect(left).toBeGreaterThan(mid);
    expect(mid).toBeGreaterThan(right);
  });

  it("round-trips between position and value", () => {
    for (const p of [0, 10, 33, 50, 77, 100]) expect(steadinessFromMinCutoff(minCutoffFromSteadiness(p))).toBeCloseTo(p, 0);
  });

  it("clamps positions and values outside the slider range", () => {
    expect(minCutoffFromSteadiness(-20)).toBe(minCutoffFromSteadiness(0));
    expect(minCutoffFromSteadiness(500)).toBe(minCutoffFromSteadiness(100));
    expect(steadinessFromMinCutoff(100)).toBe(0);
    expect(steadinessFromMinCutoff(0.001)).toBe(100);
  });
});

describe("catch-up slider (beta)", () => {
  it("moves right to a higher beta, which follows quicker", () => {
    expect(betaFromCatchUp(0)).toBeCloseTo(GAZE_TUNING_SLIDER_RANGES.catchUp.min, 3);
    expect(betaFromCatchUp(50)).toBeCloseTo(1.5, 3);
    expect(betaFromCatchUp(100)).toBeCloseTo(GAZE_TUNING_SLIDER_RANGES.catchUp.max, 3);
    expect(betaFromCatchUp(80)).toBeGreaterThan(betaFromCatchUp(20));
    for (const p of [0, 25, 50, 90]) expect(catchUpFromBeta(betaFromCatchUp(p))).toBeCloseTo(p, 0);
  });
});

describe("movement detection slider (dCutoff, advanced)", () => {
  it("moves right to a higher dCutoff", () => {
    expect(dCutoffFromMovementDetection(0)).toBeCloseTo(GAZE_TUNING_SLIDER_RANGES.movementDetection.min, 3);
    expect(dCutoffFromMovementDetection(50)).toBeCloseTo(1, 3);
    expect(dCutoffFromMovementDetection(100)).toBeCloseTo(GAZE_TUNING_SLIDER_RANGES.movementDetection.max, 3);
  });

  it("keeps every slider value inside the processor limits", () => {
    const L = GAZE_CONFIG_LIMITS;
    for (const p of [0, 100]) {
      expect(minCutoffFromSteadiness(p)).toBeGreaterThanOrEqual(L.minCutoff.min);
      expect(minCutoffFromSteadiness(p)).toBeLessThanOrEqual(L.minCutoff.max);
      expect(betaFromCatchUp(p)).toBeGreaterThanOrEqual(L.beta.min);
      expect(betaFromCatchUp(p)).toBeLessThanOrEqual(L.beta.max);
      expect(dCutoffFromMovementDetection(p)).toBeGreaterThanOrEqual(L.dCutoff.min);
      expect(dCutoffFromMovementDetection(p)).toBeLessThanOrEqual(L.dCutoff.max);
    }
  });
});

describe("sanitizeGazeTuning", () => {
  it("clamps numbers, drops unknown keys and falls back for wrong types", () => {
    expect(sanitizeGazeTuning({ minCutoff: 99, beta: -3, dCutoff: "x", blinkHold: "yes", headCompensation: false, video: "frame" })).toEqual({
      minCutoff: GAZE_CONFIG_LIMITS.minCutoff.max,
      beta: GAZE_CONFIG_LIMITS.beta.min,
      dCutoff: DEFAULT_GAZE_TUNING.dCutoff,
      blinkHold: DEFAULT_GAZE_TUNING.blinkHold,
      headCompensation: false,
      eyeMode: DEFAULT_GAZE_TUNING.eyeMode,
      holdPointer: DEFAULT_GAZE_TUNING.holdPointer,
      holdStrength: DEFAULT_GAZE_TUNING.holdStrength,
      snapToObjects: DEFAULT_GAZE_TUNING.snapToObjects,
    });
  });

  it("returns the defaults for non-objects and non-finite numbers", () => {
    expect(sanitizeGazeTuning(null)).toEqual(DEFAULT_GAZE_TUNING);
    expect(sanitizeGazeTuning(42)).toEqual(DEFAULT_GAZE_TUNING);
    expect(sanitizeGazeTuning({ minCutoff: Number.NaN, beta: Number.POSITIVE_INFINITY })).toEqual(DEFAULT_GAZE_TUNING);
  });
});

describe("sanitizeGazeConfig", () => {
  it("clamps smoothing values into their limits and keeps other fields", () => {
    const out = sanitizeGazeConfig({ ...DEFAULT_GAZE_CONFIG, minCutoff: 0, beta: 50, dCutoff: 9, medianWindow: 2.6, holdConfidence: 2, dwellDuration: 2000 });
    expect(out).toMatchObject({ minCutoff: 0.05, beta: 20, dCutoff: 5, medianWindow: 3, holdConfidence: 1, dwellDuration: 2000 });
  });

  it("replaces non-finite values with the defaults and does not mutate its input", () => {
    const input = { ...DEFAULT_GAZE_CONFIG, minCutoff: Number.NaN, medianWindow: Number.NEGATIVE_INFINITY };
    const out = sanitizeGazeConfig(input);
    expect(out.minCutoff).toBe(DEFAULT_GAZE_CONFIG.minCutoff);
    expect(out.medianWindow).toBe(DEFAULT_GAZE_CONFIG.medianWindow);
    expect(Number.isNaN(input.minCutoff)).toBe(true);
  });
});

describe("tuning persistence", () => {
  it("saves under gaze:tuning and loads the same settings back", () => {
    const storage = memoryStorage();
    const settings = {
      minCutoff: 0.2,
      beta: 3,
      dCutoff: 1.5,
      blinkHold: false,
      headCompensation: true,
      eyeMode: "left" as const,
      holdPointer: false,
      holdStrength: 0.8,
      snapToObjects: false,
    };
    saveGazeTuning(settings, storage);
    expect([...storage.data.keys()]).toEqual([GAZE_TUNING_STORAGE_KEY]);
    expect(JSON.parse(storage.data.get(GAZE_TUNING_STORAGE_KEY) ?? "{}")).toEqual(settings);
    expect(loadGazeTuning(storage)).toEqual(settings);
  });

  it("stores only the nine tuning fields, even if more are passed", () => {
    const storage = memoryStorage();
    const extra = { ...DEFAULT_GAZE_TUNING, frame: "data:image/png;base64,AAAA" } as unknown as typeof DEFAULT_GAZE_TUNING;
    saveGazeTuning(extra, storage);
    expect(Object.keys(JSON.parse(storage.data.get(GAZE_TUNING_STORAGE_KEY) ?? "{}")).sort()).toEqual([
      "beta",
      "blinkHold",
      "dCutoff",
      "eyeMode",
      "headCompensation",
      "holdPointer",
      "holdStrength",
      "minCutoff",
      "snapToObjects",
    ]);
  });

  it("returns null when nothing is saved, the JSON is corrupt or not an object", () => {
    expect(loadGazeTuning(memoryStorage())).toBeNull();
    expect(loadGazeTuning(memoryStorage({ [GAZE_TUNING_STORAGE_KEY]: "{not json" }))).toBeNull();
    expect(loadGazeTuning(memoryStorage({ [GAZE_TUNING_STORAGE_KEY]: "3" }))).toBeNull();
    expect(loadGazeTuning(null)).toBeNull();
  });

  it("clamps out-of-range saved values on load", () => {
    const storage = memoryStorage({ [GAZE_TUNING_STORAGE_KEY]: JSON.stringify({ minCutoff: 50, beta: 1 }) });
    expect(loadGazeTuning(storage)).toEqual({ ...DEFAULT_GAZE_TUNING, minCutoff: GAZE_CONFIG_LIMITS.minCutoff.max, beta: 1 });
  });

  it("clears the saved copy", () => {
    const storage = memoryStorage();
    saveGazeTuning(DEFAULT_GAZE_TUNING, storage);
    clearGazeTuning(storage);
    expect(storage.data.size).toBe(0);
  });

  it("never throws when storage is blocked or missing", () => {
    expect(() => saveGazeTuning(DEFAULT_GAZE_TUNING, throwing)).not.toThrow();
    expect(() => clearGazeTuning(throwing)).not.toThrow();
    expect(loadGazeTuning(throwing)).toBeNull();
    expect(() => saveGazeTuning(DEFAULT_GAZE_TUNING, null)).not.toThrow();
    expect(() => clearGazeTuning(null)).not.toThrow();
  });

  it("has no default storage outside a browser (node test environment)", () => {
    expect(defaultTuningStorage()).toBeNull();
  });
});

describe("eye mode in tuning settings", () => {
  it("defaults to auto and keeps a valid saved choice", () => {
    expect(DEFAULT_GAZE_TUNING.eyeMode).toBe("auto");
    const storage = memoryStorage();
    saveGazeTuning({ ...DEFAULT_GAZE_TUNING, eyeMode: "right" }, storage);
    expect(loadGazeTuning(storage)?.eyeMode).toBe("right");
  });

  it("falls back to auto for an unknown or missing saved eye mode, and old saves without it still load", () => {
    expect(sanitizeGazeTuning({ eyeMode: "third-eye" }).eyeMode).toBe("auto");
    expect(sanitizeGazeTuning({ eyeMode: 3 }).eyeMode).toBe("auto");
    const old = memoryStorage({ [GAZE_TUNING_STORAGE_KEY]: JSON.stringify({ minCutoff: 0.2, beta: 2, dCutoff: 1, blinkHold: true, headCompensation: false }) });
    expect(loadGazeTuning(old)).toMatchObject({ minCutoff: 0.2, headCompensation: false, eyeMode: "auto" });
  });

  it("counts a non-default eye mode as a change from the defaults", () => {
    expect(isDefaultGazeTuning({ ...DEFAULT_GAZE_TUNING, eyeMode: "both" })).toBe(false);
  });

  it("sanitizeGazeConfig restores an invalid eyeMode to the default", () => {
    expect(sanitizeGazeConfig({ ...DEFAULT_GAZE_CONFIG, eyeMode: "nope" as never }).eyeMode).toBe("auto");
    expect(sanitizeGazeConfig({ ...DEFAULT_GAZE_CONFIG, eyeMode: "left" }).eyeMode).toBe("left");
  });
});

describe("sanitizeGazeConfig hold and dwell tolerance fields", () => {
  it("clamps the new numbers and falls back for wrong types", () => {
    const bad = { ...DEFAULT_GAZE_CONFIG, holdStrength: 3, fixationRadius: -5, hitPadding: Number.NaN, leaveGraceMs: 99999 } as typeof DEFAULT_GAZE_CONFIG;
    const wrong = { ...bad, holdPointer: "yes", snapToObjects: 1, cameraPosition: "side" } as unknown as typeof DEFAULT_GAZE_CONFIG;
    expect(sanitizeGazeConfig(wrong)).toMatchObject({
      holdStrength: 1,
      fixationRadius: 0,
      hitPadding: DEFAULT_GAZE_CONFIG.hitPadding,
      leaveGraceMs: GAZE_CONFIG_LIMITS.leaveGraceMs.max,
      holdPointer: true,
      snapToObjects: true,
      cameraPosition: "top",
    });
    expect(sanitizeGazeConfig({ ...DEFAULT_GAZE_CONFIG, cameraPosition: "unknown" }).cameraPosition).toBe("unknown");
  });

  it("defaults to hold on, medium strength, snap on, camera on top, 16 px padding and 250 ms grace", () => {
    expect(DEFAULT_GAZE_CONFIG).toMatchObject({
      holdPointer: true,
      holdStrength: 0.5,
      snapToObjects: true,
      cameraPosition: "top",
      hitPadding: 16,
      leaveGraceMs: 250,
      fixationRadius: 0,
      dwellDuration: 800,
    });
  });
});
