import { describe, expect, it } from "vitest";
import { computeResult, formatCoordinates, formatDuration, runningScore, timeBonus } from "../game/scoring";

describe("scoring", () => {
  it("awards 100 points per checkpoint", () => {
    expect(runningScore(0)).toBe(0);
    expect(runningScore(4)).toBe(400);
  });

  it("gives two points per second left and never goes negative", () => {
    expect(timeBonus(100, 420)).toBe(640);
    expect(timeBonus(500, 420)).toBe(0);
  });

  it("adds the time bonus only when every checkpoint is collected", () => {
    const done = computeResult(6, 6, 120, 420);
    expect(done).toMatchObject({ completed: true, timeBonus: 600, score: 1200 });
    const partial = computeResult(3, 6, 120, 420);
    expect(partial).toMatchObject({ completed: false, timeBonus: 0, score: 300 });
  });

  it("treats a route without checkpoints as not completed", () => {
    expect(computeResult(0, 0, 10, 420).completed).toBe(false);
  });

  it("formats durations as m:ss", () => {
    expect(formatDuration(0)).toBe("0:00");
    expect(formatDuration(75.9)).toBe("1:15");
    expect(formatDuration(-3)).toBe("0:00");
  });
});

describe("formatCoordinates", () => {
  it("labels hemispheres", () => {
    expect(formatCoordinates(8.3, 46.56)).toBe("46.56°N 8.30°E");
    expect(formatCoordinates(-122, -33.456)).toBe("33.46°S 122.00°W");
  });
});