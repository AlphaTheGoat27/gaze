"use client";

import { useEffect, useState } from "react";
import { FrameLoop } from "../game/frameLoop";

/** Creates FLIGHT's single animation-frame loop and runs it while the component is mounted. */
export function useFrameLoop(): FrameLoop {
  const [loop] = useState(() => new FrameLoop());
  useEffect(() => {
    loop.start();
    return () => loop.stop();
  }, [loop]);
  return loop;
}