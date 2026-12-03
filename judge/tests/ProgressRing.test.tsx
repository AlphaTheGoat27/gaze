// @vitest-environment jsdom
import { cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { ProgressRing, ringCircumference, ringDashOffset } from "../components/ProgressRing";

afterEach(cleanup);

const C = ringCircumference(48);

function offsetFor(progress: number): number {
  const { getByTestId } = render(<ProgressRing progress={progress} />);
  return Number(getByTestId("progress-arc").getAttribute("stroke-dashoffset"));
}

describe("ProgressRing", () => {
  it("is empty at progress 0", () => {
    expect(offsetFor(0)).toBeCloseTo(C);
  });

  it("is half drawn at progress 0.5", () => {
    expect(offsetFor(0.5)).toBeCloseTo(C / 2);
  });

  it("is full at progress 1 and reports 100 percent", () => {
    const { getByRole } = render(<ProgressRing progress={1} />);
    expect(Number(getByRole("progressbar").querySelector("[data-testid=progress-arc]")?.getAttribute("stroke-dashoffset"))).toBeCloseTo(0);
    expect(getByRole("progressbar").getAttribute("aria-valuenow")).toBe("100");
  });

  it("clamps progress outside 0 to 1", () => {
    expect(ringDashOffset(-1)).toBeCloseTo(C);
    expect(ringDashOffset(2)).toBeCloseTo(0);
  });
});