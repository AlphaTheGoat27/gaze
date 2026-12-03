"use client";

import dynamic from "next/dynamic";
import { GazeProvider } from "@gaze/core";
import { FLIGHT_GAZE_CONFIG } from "../game/flight-config";

// Cesium and the camera only exist in the browser, so the whole app is client-only.
const FlightApp = dynamic(() => import("./FlightApp").then((m) => m.FlightApp), {
  ssr: false,
  loading: () => <div className="fixed inset-0 bg-background" />,
});

/**
 * FLIGHT steers by continuous gaze direction, not dwell, so no dwell duration is configured.
 * FLIGHT_GAZE_CONFIG starts core smoothing a little steadier; saved tuning-panel choices override it.
 */
export function FlightClient() {
  return (
    <GazeProvider config={FLIGHT_GAZE_CONFIG}>
      <FlightApp />
    </GazeProvider>
  );
}