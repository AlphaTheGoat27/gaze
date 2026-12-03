import type { GazeProcessorConfig } from "@gaze/core";

/** Dwell time to select an object. The dwell timer itself lives in @gaze/core. */
export const FIND_DWELL_MS = 700;

/** Passed to GazeProvider. Core owns smoothing, dwell timing and events. */
export const FIND_GAZE_CONFIG: Partial<GazeProcessorConfig> = { dwellDuration: FIND_DWELL_MS };

/** Width of the target list panel in px. */
export const LIST_WIDTH_PX = 220;
/** Height of the top bar (scene name, timer, score) in px. */
export const TOP_BAR_PX = 56;

/** Delay between the end of a round and the results screen. */
export const EXPIRED_DELAY_MS = 2000;
export const WON_DELAY_MS = 1000;
