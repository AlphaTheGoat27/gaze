export { MockGazeProvider } from "./MockGazeProvider";
export type { MockGazeProviderProps } from "./MockGazeProvider";
export { MockGazeEstimator, emitGazeScript } from "./mock-estimator";
export type { MockGazeScript } from "./mock-estimator";

/**
 * Near pass-through smoothing for tests: no median and a One Euro filter that follows a jump within
 * about one sample. A held point still comes out exactly. Pass as `config` to MockGazeProvider.
 */
export const FAST_SMOOTHING_CONFIG = { medianWindow: 1, minCutoff: 3, beta: 20, dCutoff: 5 } as const;
