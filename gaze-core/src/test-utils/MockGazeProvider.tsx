import { useEffect, useRef, type ReactNode } from "react";
import { GazeProvider } from "../context/GazeProvider";
import { useGazeContext } from "../hooks/useGazeContext";
import type { GazeProcessorConfig } from "../types";
import { MockGazeEstimator, type MockGazeScript } from "./mock-estimator";

export interface MockGazeProviderProps {
  script: MockGazeScript[];
  config?: Partial<GazeProcessorConfig>;
  /** ms between steps. Omit to emit the whole script synchronously after mount. */
  intervalMs?: number;
  children: ReactNode;
}

function Player({ estimator, script, intervalMs }: { estimator: MockGazeEstimator; script: MockGazeScript[]; intervalMs?: number }) {
  const { runtime } = useGazeContext();
  useEffect(() => {
    let cancelled = false;
    runtime.engine.patch({ cameraStatus: "active", calibrationStatus: "complete", calibrationQuality: "good" });
    void runtime.start().then(() => {
      if (!cancelled) estimator.play(script, intervalMs);
    });
    return () => {
      cancelled = true;
    };
    // the script is played once per mount
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [runtime, estimator]);
  return null;
}

/** GazeProvider driven by a script instead of a camera. For tests only. */
export function MockGazeProvider({ script, config, intervalMs, children }: MockGazeProviderProps) {
  const estimator = useRef<MockGazeEstimator | null>(null);
  if (!estimator.current) estimator.current = new MockGazeEstimator();
  const mock = estimator.current;
  return (
    <GazeProvider
      config={config}
      runtimeOptions={{ useCamera: false, createEstimator: () => mock, now: () => mock.lastTimestamp }}
    >
      <Player estimator={mock} script={script} intervalMs={intervalMs} />
      {children}
    </GazeProvider>
  );
}

