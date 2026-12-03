"use client";

import dynamic from "next/dynamic";
import { GazeProvider } from "@gaze/core";
import { FIND_GAZE_CONFIG } from "../game/find-config";

// The camera only exists in the browser, so the app is client-only.
const FindApp = dynamic(() => import("./FindApp").then((m) => m.FindApp), {
  ssr: false,
  loading: () => <div className="fixed inset-0 bg-background" />,
});

/** FIND selects by dwell. The 700 ms duration is set here and applied by Gaze Core. */
export function FindClient() {
  return (
    <GazeProvider config={FIND_GAZE_CONFIG}>
      <FindApp />
    </GazeProvider>
  );
}