"use client";

import dynamic from "next/dynamic";
import { GazeProvider } from "@gaze/core";

// Cesium and the camera only exist in the browser, so the whole app is client-only.
const FlightApp = dynamic(() => import("./FlightApp").then((m) => m.FlightApp), {
  ssr: false,
  loading: () => <div className="fixed inset-0 bg-background" />,
});

/** FLIGHT steers by continuous gaze direction, not dwell, so no dwell duration is configured. */
export function FlightClient() {
  return (
    <GazeProvider>
      <FlightApp />
    </GazeProvider>
  );
}