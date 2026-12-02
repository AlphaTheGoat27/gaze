import { describe, expect, it } from "vitest";
import {
  IDENTITY_MAPPING,
  QUALITY_THRESHOLDS,
  applyMapping,
  defaultCalibrationGrid,
  fitAffine,
  qualityFromScore,
  sampleStats,
  scoreCalibration,
  type CalibrationPointData,
} from "../src/calibration/calibration-math";

/** Deterministic pseudo-noise in [-amp, amp]. */
function noise(i: number, amp: number): number {
  return Math.sin(i * 12.9898) * amp;
}

function pointsWithJitter(amp: number, bias = 0): CalibrationPointData[] {
  return defaultCalibrationGrid().map((target, p) => ({
    target,
    samples: Array.from({ length: 30 }, (_, i) => ({
      x: target.x + bias + noise(p * 100 + i, amp),
      y: target.y + bias + noise(p * 100 + i + 0.5, amp),
    })),
  }));
}

describe("defaultCalibrationGrid", () => {
  it("is a 3x3 grid inside the screen", () => {
    const grid = defaultCalibrationGrid();
    expect(grid).toHaveLength(9);
    for (const p of grid) {
      expect(p.x).toBeGreaterThan(0);
      expect(p.x).toBeLessThan(1);
    }
  });
});

describe("sampleStats", () => {
  it("returns mean and variance", () => {
    const { mean, variance } = sampleStats([
      { x: 0, y: 0 },
      { x: 2, y: 0 },
    ]);
    expect(mean).toEqual({ x: 1, y: 0 });
    expect(variance).toBe(1);
  });

  it("handles no samples", () => {
    expect(sampleStats([]).variance).toBe(0);
  });
});

describe("fitAffine / applyMapping", () => {
  it("recovers a known linear distortion", () => {
    const distort = (p: { x: number; y: number }) => ({ x: 0.8 * p.x + 0.05, y: 0.9 * p.y + 0.02 });
    const pairs = defaultCalibrationGrid().map((to) => ({ from: distort(to), to }));
    const mapping = fitAffine(pairs);
    expect(mapping).not.toBeNull();
    for (const { from, to } of pairs) {
      const out = applyMapping(mapping ?? IDENTITY_MAPPING, from);
      expect(out.x).toBeCloseTo(to.x, 5);
      expect(out.y).toBeCloseTo(to.y, 5);
    }
  });

  it("returns null with fewer than three pairs or collinear inputs", () => {
    expect(fitAffine([{ from: { x: 0, y: 0 }, to: { x: 0, y: 0 } }])).toBeNull();
    const line = [0.1, 0.5, 0.9].map((v) => ({ from: { x: v, y: v }, to: { x: v, y: v } }));
    expect(fitAffine(line)).toBeNull();
  });

  it("clamps mapped output to 0..1", () => {
    expect(applyMapping({ ...IDENTITY_MAPPING, cx: 2, cy: -2 }, { x: 0.5, y: 0.5 })).toEqual({ x: 1, y: 0 });
  });
});

describe("scoreCalibration", () => {
  it("rates tight, accurate samples as good", () => {
    const score = scoreCalibration(pointsWithJitter(0.01));
    expect(score.quality).toBe("good");
    expect(score.score).toBeLessThanOrEqual(QUALITY_THRESHOLDS.good);
  });

  it("rates moderately spread samples as acceptable", () => {
    const score = scoreCalibration(pointsWithJitter(0.12));
    expect(score.quality).toBe("acceptable");
  });

  it("rates widely spread samples as poor", () => {
    const score = scoreCalibration(pointsWithJitter(0.6));
    expect(score.quality).toBe("poor");
  });

  it("gets worse as sample variance grows", () => {
    const low = scoreCalibration(pointsWithJitter(0.02)).meanSpread;
    const high = scoreCalibration(pointsWithJitter(0.2)).meanSpread;
    expect(high).toBeGreaterThan(low);
  });

  it("counts a consistent offset as error even when variance is tiny", () => {
    const score = scoreCalibration(pointsWithJitter(0.001, 0.2));
    expect(score.meanSpread).toBeLessThan(0.01);
    expect(score.meanError).toBeGreaterThan(0.2);
    expect(score.quality).toBe("poor");
  });

  it("scores a correcting mapping on the corrected samples", () => {
    const mapping = { ...IDENTITY_MAPPING, cx: -0.2, cy: -0.2 };
    const score = scoreCalibration(pointsWithJitter(0.001, 0.2), mapping);
    expect(score.quality).toBe("good");
  });

  it("is poor when there are no samples", () => {
    expect(scoreCalibration([{ target: { x: 0.5, y: 0.5 }, samples: [] }]).quality).toBe("poor");
  });
});

describe("qualityFromScore", () => {
  it("uses inclusive upper bounds", () => {
    expect(qualityFromScore(QUALITY_THRESHOLDS.good)).toBe("good");
    expect(qualityFromScore(QUALITY_THRESHOLDS.good + 0.001)).toBe("acceptable");
    expect(qualityFromScore(QUALITY_THRESHOLDS.acceptable)).toBe("acceptable");
    expect(qualityFromScore(QUALITY_THRESHOLDS.acceptable + 0.001)).toBe("poor");
  });
});
