import { describe, expect, it } from "vitest";
import { createGame, dangersOf, judgeGameReducer, resultOf, timeRemaining, type JudgeGameState } from "../game/judgeGame";
import { finalScore, formatTime, timeBonus } from "../game/scoring";
import { airport } from "../scenarios";
import type { JudgeScenario } from "../src/app/types";

const scenario = airport as JudgeScenario;
const [first, second] = dangersOf(scenario);
const safe = scenario.objects.find((o) => !o.isDanger);
if (!first || !second || !safe) throw new Error("airport needs two dangers and a safe object");

const detect = (s: JudgeGameState, objectId: string): JudgeGameState => judgeGameReducer(s, { type: "detect", objectId });
const tick = (s: JudgeGameState, dtSeconds: number): JudgeGameState => judgeGameReducer(s, { type: "tick", dtSeconds });

describe("judge game state", () => {
  it("awards one point when a danger is detected", () => {
    const s = detect(createGame(scenario), first.id);
    expect(s.score).toBe(1);
    expect(s.detected.map((d) => d.objectId)).toEqual([first.id]);
    expect(s.latest).toEqual({ objectId: first.id, seq: 1 });
  });

  it("never awards a second point for the same danger", () => {
    const s = detect(detect(createGame(scenario), first.id), first.id);
    expect(s.score).toBe(1);
    expect(s.detected).toHaveLength(1);
  });

  it("never scores a safe object", () => {
    const s = detect(createGame(scenario), safe.id);
    expect(s.score).toBe(0);
    expect(s.detected).toHaveLength(0);
    expect(s.latest).toBeNull();
  });

  it("ignores unknown ids", () => {
    expect(detect(createGame(scenario), "nope").score).toBe(0);
  });

  it("completes the round when every danger is found", () => {
    const s = detect(detect(createGame(scenario), first.id), second.id);
    expect(s.status).toBe("complete");
    expect(detect(s, first.id)).toBe(s);
  });

  it("ends the round when the timer runs out and then ignores detections", () => {
    let s = tick(createGame(scenario, 2), 1.5);
    expect(s.status).toBe("playing");
    expect(timeRemaining(s)).toBeCloseTo(0.5);
    s = tick(s, 1);
    expect(s.status).toBe("expired");
    expect(timeRemaining(s)).toBe(0);
    expect(detect(s, first.id).score).toBe(0);
  });

  it("ignores zero or negative ticks", () => {
    const s = createGame(scenario);
    expect(tick(s, 0)).toBe(s);
  });

  it("records when each danger was found", () => {
    const s = detect(tick(createGame(scenario), 3), first.id);
    expect(s.detected[0]?.atSeconds).toBe(3);
  });
});

describe("scoring", () => {
  it("computes the time bonus as floor((limit - elapsed) / 5), never below zero", () => {
    expect(timeBonus(60, 12)).toBe(9);
    expect(timeBonus(60, 59)).toBe(0);
    expect(timeBonus(60, 70)).toBe(0);
  });

  it("adds dangers and bonus for the final score", () => {
    expect(finalScore(3, 60, 20)).toBe(11);
  });

  it("reports the bonus for a completed round and none after expiry", () => {
    let s = tick(createGame(scenario), 10);
    s = detect(detect(s, first.id), second.id);
    expect(resultOf(s)).toEqual({ dangers: 2, bonus: 10, total: 12 });
    const expired = detect(tick(createGame(scenario, 5), 6), first.id);
    expect(resultOf(expired)).toEqual({ dangers: 0, bonus: 0, total: 0 });
  });

  it("formats time as m:ss and rounds up", () => {
    expect(formatTime(65)).toBe("1:05");
    expect(formatTime(0.2)).toBe("0:01");
    expect(formatTime(-3)).toBe("0:00");
  });
});