export { MockGazeProvider } from "./MockGazeProvider";
export type { MockGazeProviderProps } from "./MockGazeProvider";
export { MockGazeEstimator, emitGazeScript } from "./mock-estimator";
export type { MockGazeScript } from "./mock-estimator";

/**
 * Near pass-through smoothing for tests: no median, a One Euro filter that follows a jump within about
 * one sample, and no pointer hold (which would keep the pointer on a stared-at spot for a few samples).
 * A held point still comes out exactly. Pass as `config` to MockGazeProvider.
 */
export const FAST_SMOOTHING_CONFIG = { medianWindow: 1, minCutoff: 3, beta: 20, dCutoff: 5, holdPointer: false } as const;
