import { describe, expect, it } from "vitest";
import { DEFAULT_FLIGHT_CONFIG, TURN_SENSITIVITY, configForSensitivity, sensitivityScale } from "../game/flight-config";

describe("turn sensitivity", () => {
  it("is 1x at the default, gentler below and sharper above", () => {
    expect(sensitivityScale(TURN_SENSITIVITY.defaultValue)).toBe(1);
    expect(sensitivityScale(0)).toBe(TURN_SENSITIVITY.minScale);
    expect(sensitivityScale(100)).toBe(TURN_SENSITIVITY.maxScale);
    expect(sensitivityScale(25)).toBeCloseTo(0.75, 6);
  });

  it("clamps out-of-range and invalid values", () => {
    expect(sensitivityScale(-20)).toBe(TURN_SENSITIVITY.minScale);
    expect(sensitivityScale(500)).toBe(TURN_SENSITIVITY.maxScale);
    expect(sensitivityScale(Number.NaN)).toBe(1);
  });

  it("scales turn and climb rates but not the dead zone, curve or bank", () => {
    const gentle = configForSensitivity(0);
    expect(gentle.maxTurnRate).toBeCloseTo(DEFAULT_FLIGHT_CONFIG.maxTurnRate * 0.5, 6);
    expect(gentle.maxClimbRate).toBeCloseTo(DEFAULT_FLIGHT_CONFIG.maxClimbRate * 0.5, 6);
    expect(gentle.deadZone).toBe(DEFAULT_FLIGHT_CONFIG.deadZone);
    expect(gentle.expo).toBe(DEFAULT_FLIGHT_CONFIG.expo);
    expect(gentle.maxBank).toBe(DEFAULT_FLIGHT_CONFIG.maxBank);
    expect(configForSensitivity(50)).toEqual(DEFAULT_FLIGHT_CONFIG);
  });
});