// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { formInReadingOrder, Last5Form } from "./last-5-form";

describe("Last5Form", () => {
  it("reads oldest to latest, left to right, from a latest-first list", () => {
    expect(formInReadingOrder(["W", "L", "D"])).toEqual(["D", "L", "W"]);
  });

  it("rings the latest game, the one on the right, and names the order", () => {
    const { container } = render(<Last5Form results={["W", "L", "L"]} />);
    expect(screen.getByRole("img")).toHaveAccessibleName("Form, oldest to latest: Loss, Loss, Win");
    const chips = container.querySelectorAll("span[aria-hidden]");
    expect(chips[chips.length - 1]).toHaveClass("ring-2", "bg-success/90");
    expect(chips[0]).not.toHaveClass("ring-2");
  });
});
