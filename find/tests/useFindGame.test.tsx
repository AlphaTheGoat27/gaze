// @vitest-environment jsdom
import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useFindGame } from "../hooks/useFindGame";
import { getScene } from "../scenes";

const scene = getScene("beach");
if (!scene) throw new Error("beach scene missing");

describe("useFindGame", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("raises the score and records the object when a target is selected", () => {
    const { result } = renderHook(() => useFindGame(scene));
    act(() => result.current.select("red-umbrella"));
    expect(result.current.state.found).toEqual(["red-umbrella"]);
    expect(result.current.state.score).toBe(200);
  });

  it("leaves the score alone for a distractor", () => {
    const { result } = renderHook(() => useFindGame(scene));
    act(() => result.current.select("surfboard"));
    expect(result.current.state.score).toBe(0);
    expect(result.current.state.incorrect).toBe(1);
  });

  it("does not score the same object twice", () => {
    const { result } = renderHook(() => useFindGame(scene));
    act(() => result.current.select("straw-hat"));
    act(() => result.current.select("straw-hat"));
    expect(result.current.state.found).toEqual(["straw-hat"]);
  });

  it("ends the round when the time runs out", () => {
    const { result } = renderHook(() => useFindGame(scene, { timeLimit: 2 }));
    act(() => {
      vi.advanceTimersByTime(2500);
    });
    expect(result.current.state.status).toBe("expired");
  });

  it("holds the timer while inactive", () => {
    const { result } = renderHook(() => useFindGame(scene, { active: false, timeLimit: 2 }));
    act(() => {
      vi.advanceTimersByTime(5000);
    });
    expect(result.current.state.status).toBe("playing");
    expect(result.current.state.timeRemaining).toBe(2);
  });
});