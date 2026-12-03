import { describe, expect, it } from "vitest";
import { createGame, findGameReducer, targetsOf, type FindGameState } from "../game/findGame";
import type { FindScene } from "../src/app/types";

const region = { x: 0.1, y: 0.1, width: 0.2, height: 0.2 };
const scene: FindScene = {
  id: "test",
  name: "Test",
  description: "",
  timeLimit: 100,
  difficulty: "easy",
  backgroundImage: "/scenes/test.png",
  backgroundSize: { width: 1000, height: 600 },
  objects: [
    { id: "a", label: "A", isTarget: true, region },
    { id: "b", label: "B", isTarget: true, region },
    { id: "x", label: "X", isTarget: false, region },
  ],
};

const select = (s: FindGameState, objectId: string): FindGameState => findGameReducer(s, { type: "select", objectId });
const tick = (s: FindGameState, dtSeconds: number): FindGameState => findGameReducer(s, { type: "tick", dtSeconds });

describe("findGameReducer", () => {
  it("starts with no progress", () => {
    const s = createGame(scene);
    expect(s).toMatchObject({ status: "playing", found: [], incorrect: 0, score: 0, timeRemaining: 100 });
  });

  it("lists the targets of a scene", () => {
    expect(targetsOf(scene)).toEqual(["a", "b"]);
  });

  it("marks a correct object found and adds its score", () => {
    const s = select(createGame(scene), "a");
    expect(s.found).toEqual(["a"]);
    expect(s.score).toBe(200);
    expect(s.feedback).toMatchObject({ kind: "found", objectId: "a" });
  });

  it("scores less as time runs down", () => {
    const s = select(tick(createGame(scene), 50), "a");
    expect(s.score).toBe(150);
  });

  it("changes nothing but the miss count for a wrong object", () => {
    const s = select(createGame(scene), "x");
    expect(s.found).toEqual([]);
    expect(s.score).toBe(0);
    expect(s.incorrect).toBe(1);
    expect(s.feedback).toMatchObject({ kind: "wrong", objectId: "x" });
  });

  it("collects each object once", () => {
    const once = select(createGame(scene), "a");
    const twice = select(once, "a");
    expect(twice).toBe(once);
    expect(twice.score).toBe(200);
  });

  it("ignores an unknown object", () => {
    const s = createGame(scene);
    expect(select(s, "nope")).toBe(s);
  });

  it("restarts feedback with a new sequence number on each event", () => {
    const first = select(createGame(scene), "x");
    const second = select(first, "x");
    expect(second.feedback?.seq).toBeGreaterThan(first.feedback?.seq ?? 0);
  });

  it("wins when every target is found", () => {
    const s = select(select(createGame(scene), "a"), "b");
    expect(s.status).toBe("won");
  });

  it("counts the timer down and ends the round at zero", () => {
    const mid = tick(createGame(scene), 40);
    expect(mid.timeRemaining).toBe(60);
    expect(mid.status).toBe("playing");
    const end = tick(mid, 100);
    expect(end.timeRemaining).toBe(0);
    expect(end.status).toBe("expired");
  });

  it("ignores a zero or negative tick", () => {
    const s = createGame(scene);
    expect(tick(s, 0)).toBe(s);
    expect(tick(s, -1)).toBe(s);
  });

  it("accepts no more input after the round ends", () => {
    const expired = tick(createGame(scene), 200);
    expect(select(expired, "a")).toBe(expired);
    expect(tick(expired, 1)).toBe(expired);
  });
});