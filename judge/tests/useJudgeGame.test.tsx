// @vitest-environment jsdom
import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useJudgeGame } from "../hooks/useJudgeGame";
import { getScenario } from "../scenarios";

const scenario = getScenario("airport");
if (!scenario) throw new Error("airport scenario missing");

describe("useJudgeGame", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("awards one point for a detected danger and none for a repeat", () => {
    const { result } = renderHook(() => useJudgeGame(scenario));
    act(() => result.current.detect("unattended-red-bag"));
    act(() => result.current.detect("unattended-red-bag"));
    expect(result.current.state.score).toBe(1);
  });

  it("never scores a safe object", () => {
    const { result } = renderHook(() => useJudgeGame(scenario));
    act(() => result.current.detect("security-officer"));
    expect(result.current.state.score).toBe(0);
  });

  it("ends the round when the time runs out", () => {
    const { result } = renderHook(() => useJudgeGame(scenario, { timeLimit: 2 }));
    act(() => {
      vi.advanceTimersByTime(2500);
    });
    expect(result.current.state.status).toBe("expired");
  });

  it("holds the timer while inactive", () => {
    const { result } = renderHook(() => useJudgeGame(scenario, { active: false, timeLimit: 2 }));
    act(() => {
      vi.advanceTimersByTime(5000);
    });
    expect(result.current.state.status).toBe("playing");
    expect(result.current.state.elapsed).toBe(0);
  });
});