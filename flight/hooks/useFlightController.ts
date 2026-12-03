"use client";

import { useEffect, useRef, useState, type MutableRefObject } from "react";
import { useGazeEvents } from "@gaze/core";
import { gazeToOffset } from "../game/flightController";
import type { FlightInput } from "../game/types";

const KEY_DIRECTIONS: Record<string, { x: number; y: number }> = {
  ArrowLeft: { x: -1, y: 0 },
  a: { x: -1, y: 0 },
  ArrowRight: { x: 1, y: 0 },
  d: { x: 1, y: 0 },
  ArrowUp: { x: 0, y: -1 },
  w: { x: 0, y: -1 },
  ArrowDown: { x: 0, y: 1 },
  s: { x: 0, y: 1 },
};

export interface FlightInputHandle {
  /** Latest steering input. Read it every frame; it never triggers a render. */
  inputRef: MutableRefObject<FlightInput>;
  /** True between gaze:lost and gaze:restored. */
  trackingLost: boolean;
}

/**
 * Turns Gaze Core events (gaze:move, gaze:lost, gaze:restored) into flight steering input.
 * Arrow keys and WASD steer too, which is the keyboard fallback. Pressing a key counts as tracking.
 *
 * No gaze filtering happens here; holding the pointer when the user looks away or blinks is Gaze Core's job.
 * The only app rule: the steering target is frozen while core reports gaze:lost (and core sends no gaze:move
 * while the eyes are closed, so the last target is kept then too).
 * In mouse mode Gaze Core feeds the mouse position through the same events.
 */
export function useFlightInput(): FlightInputHandle {
  const events = useGazeEvents();
  const inputRef = useRef<FlightInput>({ offsetX: 0, offsetY: 0, tracking: true });
  const [trackingLost, setTrackingLost] = useState(false);

  useEffect(() => {
    let gazeX = 0;
    let gazeY = 0;
    let lost = false;
    const pressed = new Set<string>();

    const recompute = (): void => {
      if (pressed.size > 0) {
        let x = 0;
        let y = 0;
        pressed.forEach((key) => {
          const d = KEY_DIRECTIONS[key];
          if (d) {
            x += d.x;
            y += d.y;
          }
        });
        inputRef.current = { offsetX: Math.max(-1, Math.min(1, x)), offsetY: Math.max(-1, Math.min(1, y)), tracking: true };
        return;
      }
      inputRef.current = { offsetX: gazeX, offsetY: gazeY, tracking: !lost };
    };

    const offMove = events.on("gaze:move", ({ x, y }) => {
      if (lost) return; // frozen until gaze:restored
      const offset = gazeToOffset({ x, y });
      gazeX = offset.offsetX;
      gazeY = offset.offsetY;
      recompute();
    });
    const offLost = events.on("gaze:lost", () => {
      lost = true;
      setTrackingLost(true);
      recompute();
    });
    const offRestored = events.on("gaze:restored", () => {
      lost = false;
      setTrackingLost(false);
      recompute();
    });

    const normalize = (key: string): string => (key.length === 1 ? key.toLowerCase() : key);
    const onKeyDown = (e: KeyboardEvent): void => {
      const key = normalize(e.key);
      if (key in KEY_DIRECTIONS) {
        pressed.add(key);
        recompute();
      }
    };
    const onKeyUp = (e: KeyboardEvent): void => {
      pressed.delete(normalize(e.key));
      recompute();
    };
    const onBlur = (): void => {
      pressed.clear();
      recompute();
    };
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    window.addEventListener("blur", onBlur);

    return () => {
      offMove();
      offLost();
      offRestored();
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
      window.removeEventListener("blur", onBlur);
    };
  }, [events]);

  return { inputRef, trackingLost };
}