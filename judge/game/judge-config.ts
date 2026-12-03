import type { GazeProcessorConfig } from "@gaze/core";

/** Dwell time to confirm a danger (user decision: 800 ms for every app). Fixed; the player cannot change it. The timer lives in @gaze/core. */
export const JUDGE_DWELL_MS = 800;

/** Passed to GazeProvider. Core owns smoothing, dwell timing and events. */
export const JUDGE_GAZE_CONFIG: Partial<GazeProcessorConfig> = { dwellDuration: JUDGE_DWELL_MS };

/** Height of the HUD bar (scenario name, found count, countdown) in px. */
export const TOP_BAR_PX = 56;

/** How long the explanation panel stays after a detection. */
export const EXPLANATION_MS = 3000;

/** Delay between the end of a round and the results screen. */
export const END_DELAY_MS = 1500;

/** Seconds per bonus point: timeBonus = max(0, floor((timeLimit - elapsed) / 5)). */
export const BONUS_SECONDS_PER_POINT = 5;