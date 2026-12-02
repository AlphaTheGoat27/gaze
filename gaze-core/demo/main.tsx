import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { GazeProvider } from "@gaze/core";
import { App } from "./App";

const root = document.getElementById("root");
if (!root) throw new Error("Missing #root element");

createRoot(root).render(
  <StrictMode>
    <GazeProvider config={{ dwellDuration: 1500 }}>
      <App />
    </GazeProvider>
  </StrictMode>,
);