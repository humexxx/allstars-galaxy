// @vitest-environment jsdom
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { AssistantBubble, AssistantStatus, Suggestions } from "./messages";

describe("AssistantBubble", () => {
  it("draws runs of dashed lines as a list between its paragraphs", () => {
    const { container } = render(
      <AssistantBubble text={"Two things are open:\n- The return flight\n- The last two nights\n\nWant a draft?"} />
    );
    expect(container.querySelectorAll("p")).toHaveLength(2);
    expect(screen.getAllByRole("listitem").map((li) => li.textContent)).toEqual([
      "The return flight",
      "The last two nights",
    ]);
  });

  it("fades each word in while the answer is arriving, and keeps the ones already there", () => {
    const { container, rerender } = render(<AssistantBubble text="Here is" streaming />);
    const first = container.querySelectorAll(".assistant-word");
    expect([...first].map((w) => w.textContent)).toEqual(["Here", "is"]);

    rerender(<AssistantBubble text="Here is the plan" streaming />);
    const words = container.querySelectorAll(".assistant-word");
    expect(words).toHaveLength(4);
    // The same elements, so a word that was on screen does not fade in twice.
    expect(words[0]).toBe(first[0]);
    expect(container.textContent).toBe("Here is the plan");
  });

  it("is plain text once the answer is in", () => {
    const { container } = render(<AssistantBubble text="Here is the plan" />);
    expect(container.querySelector(".assistant-word")).toBeNull();
    expect(container.textContent).toBe("Here is the plan");
  });
});

describe("AssistantStatus", () => {
  it("says what the assistant is doing, or that it is thinking", () => {
    const { rerender } = render(<AssistantStatus label={null} />);
    expect(screen.getByRole("status")).toHaveTextContent("Thinking…");
    rerender(<AssistantStatus label="Reading your trips" />);
    expect(screen.getByRole("status")).toHaveTextContent("Reading your trips");
    expect(screen.getByRole("status").querySelector("svg")).toHaveAttribute("data-thinking", "true");
  });
});

describe("Suggestions", () => {
  it("opens an empty chat with a line of its own and hands back the one picked", () => {
    const onPick = vi.fn();
    render(<Suggestions title="Where to next?" items={["Plan Orlando", "Move it a day"]} onPick={onPick} />);
    expect(screen.getByText("Where to next?")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Move it a day" }));
    expect(onPick).toHaveBeenCalledWith("Move it a day");
  });
});
