"use client";

import dynamic from "next/dynamic";
import { GazeProvider } from "@gaze/core";
import { JUDGE_GAZE_CONFIG } from "../game/judge-config";

// The camera only exists in the browser, so the app is client-only.
const JudgeApp = dynamic(() => import("./JudgeApp").then((m) => m.JudgeApp), {
  ssr: false,
  loading: () => <div className="fixed inset-0 bg-background" />,
});

/** JUDGE confirms a danger by dwell. The fixed 800 ms is set here and applied by Gaze Core. */
export function JudgeClient() {
  return (
    <GazeProvider config={JUDGE_GAZE_CONFIG}>
      <JudgeApp />
    </GazeProvider>
  );
}