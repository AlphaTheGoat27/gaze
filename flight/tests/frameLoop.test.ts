import { describe, expect, it } from "vitest";
import { FrameLoop, MAX_FRAME_DT } from "../game/frameLoop";

function manualScheduler() {
  const queue: Array<(now: number) => void> = [];
  return {
    queue,
    request: (cb: (now: number) => void) => queue.push(cb),
    cancel: () => {
      queue.length = 0;
    },
  };
}

describe("FrameLoop", () => {
  it("runs simulate, then pose, then render in one frame with the same dt", () => {
    const loop = new FrameLoop(manualScheduler());
    const calls: string[] = [];
    loop.add("render", (dt) => calls.push(`render ${dt}`));
    loop.add("simulate", (dt) => calls.push(`simulate ${dt}`));
    loop.add("pose", (dt) => calls.push(`pose ${dt}`));
    loop.tick(1000);
    loop.tick(1016);
    expect(calls).toEqual(["simulate 0", "pose 0", "render 0", "simulate 0.016", "pose 0.016", "render 0.016"]);
  });

  it("caps long gaps so a hidden tab does not jump the plane", () => {
    const loop = new FrameLoop(manualScheduler());
    const dts: number[] = [];
    loop.add("simulate", (dt) => dts.push(dt));
    loop.tick(0);
    loop.tick(5000);
    expect(dts).toEqual([0, MAX_FRAME_DT]);
  });

  it("schedules itself while running and stops cleanly", () => {
    const scheduler = manualScheduler();
    const loop = new FrameLoop(scheduler);
    let frames = 0;
    const remove = loop.add("pose", () => frames++);
    loop.start();
    expect(loop.running).toBe(true);
    scheduler.queue.shift()?.(0);
    scheduler.queue.shift()?.(16);
    expect(frames).toBe(2);
    remove();
    scheduler.queue.shift()?.(32);
    expect(frames).toBe(2);
    loop.stop();
    expect(loop.running).toBe(false);
    expect(scheduler.queue).toHaveLength(0);
  });
});