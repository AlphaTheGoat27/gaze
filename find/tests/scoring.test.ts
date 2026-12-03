import { describe, expect, it } from "vitest";
import { formatTime, objectScore } from "../game/scoring";

describe("objectScore", () => {
  it("gives 200 with the full time left", () => {
    expect(objectScore(90, 90)).toBe(200);
  });
  it("gives 150 with half the time left", () => {
    expect(objectScore(45, 90)).toBe(150);
  });
  it("gives 100 when no time is left", () => {
    expect(objectScore(0, 90)).toBe(100);
  });
  it("clamps a ratio outside 0 to 1", () => {
    expect(objectScore(500, 90)).toBe(200);
    expect(objectScore(-5, 90)).toBe(100);
  });
  it("gives 100 for a zero time limit", () => {
    expect(objectScore(0, 0)).toBe(100);
  });
});

describe("formatTime", () => {
  it("formats minutes and padded seconds", () => {
    expect(formatTime(125)).toBe("2:05");
    expect(formatTime(0)).toBe("0:00");
  });
  it("rounds up so time left never reads 0:00", () => {
    expect(formatTime(0.2)).toBe("0:01");
  });
  it("never goes negative", () => {
    expect(formatTime(-3)).toBe("0:00");
  });
});