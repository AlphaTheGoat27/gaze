// @vitest-environment jsdom
import { cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { TargetList } from "../components/TargetList";

const region = { x: 0, y: 0, width: 0.1, height: 0.1 };
const targets = [
  { id: "a", label: "Red umbrella", isTarget: true, region },
  { id: "b", label: "Yellow backpack", isTarget: true, region },
];

describe("TargetList", () => {
  afterEach(cleanup);

  it("shows every target and how many are found", () => {
    const { container } = render(<TargetList targets={targets} found={["a"]} />);
    const text = container.textContent ?? "";
    expect(text).toContain("Red umbrella");
    expect(text).toContain("Yellow backpack");
    expect(text).toContain("Find these (1/2)");
  });

  it("marks only the found target as found", () => {
    render(<TargetList targets={targets} found={["a"]} />);
    const items = Array.from(document.querySelectorAll("li"));
    expect(items.map((li) => li.getAttribute("data-found"))).toEqual(["true", "false"]);
    expect(items[0]?.textContent).toContain("found");
  });
});