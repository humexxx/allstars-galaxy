// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { SheetCheckDialog, type SheetCheckRun } from "./sheet-check-dialog";

const run = (over: Partial<SheetCheckRun>): SheetCheckRun => ({
  name: "Vida",
  withAttach: true,
  step: "attaching",
  read: null,
  outcome: null,
  failure: null,
  ...over,
});
const states = (): (string | null)[] =>
  screen.getAllByRole("listitem").map((item) => item.getAttribute("data-state"));
const noop = (): void => undefined;
const quiet = { onAnswer: noop, onSkipQuestions: noop };

describe("SheetCheckDialog", () => {
  afterEach(cleanup);

  it("walks the steps in order, one active at a time", () => {
    const { rerender } = render(<SheetCheckDialog {...quiet} run={run({})} onClose={noop} onReview={noop} />);
    expect(states()).toEqual(["active", "waiting", "waiting"]);
    expect(screen.getByText("Attaching the spreadsheet")).toBeTruthy();

    rerender(<SheetCheckDialog {...quiet} run={run({ step: "reading" })} onClose={noop} onReview={noop} />);
    expect(states()).toEqual(["done", "active", "waiting"]);
    expect(screen.getByText("Spreadsheet attached")).toBeTruthy();

    rerender(
      <SheetCheckDialog {...quiet} run={run({ step: "comparing", read: { tabs: 3, rows: 214 } })} onClose={noop} onReview={noop} />
    );
    expect(states()).toEqual(["done", "done", "active"]);
    expect(screen.getByText("3 tabs, 214 rows with content.")).toBeTruthy();
  });

  it("starts in Google's picker when the sheet is still to be chosen", () => {
    render(<SheetCheckDialog {...quiet} run={run({ withChoose: true, step: "choosing", name: null })} onClose={noop} onReview={noop} />);
    expect(states()).toEqual(["active", "waiting", "waiting", "waiting"]);
    expect(screen.getByText("Choose a spreadsheet")).toBeTruthy();
  });

  it("leaves the attaching step out of a plain check", () => {
    render(<SheetCheckDialog {...quiet} run={run({ withAttach: false, step: "reading" })} onClose={noop} onReview={noop} />);
    expect(states()).toEqual(["active", "waiting"]);
  });

  it("ends on the changes found and leads to their review", () => {
    const onReview = vi.fn();
    render(
      <SheetCheckDialog
        {...quiet}
        run={run({ step: null, read: { tabs: 1, rows: 40 }, outcome: { kind: "pending", count: 5 } })}
        onClose={noop}
        onReview={onReview}
      />
    );
    expect(states()).toEqual(["done", "done", "done"]);
    expect(screen.getByText("Your spreadsheet has 5 changes for the plan")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Review 5 changes" }));
    expect(onReview).toHaveBeenCalled();
  });

  it("says the plan matches when nothing differs", () => {
    render(
      <SheetCheckDialog {...quiet} run={run({ step: null, outcome: { kind: "up-to-date" } })} onClose={noop} onReview={noop} />
    );
    expect(screen.getByText("Your plan matches the spreadsheet")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Done" })).toBeTruthy();
  });

  it("marks the step that failed and says why", () => {
    render(
      <SheetCheckDialog
        {...quiet}
        run={run({ step: "reading", failure: { at: "reading", message: "Google no longer allows access." } })}
        onClose={noop}
        onReview={noop}
      />
    );
    expect(states()).toEqual(["done", "failed", "waiting"]);
    expect(screen.getByRole("alert").textContent).toBe("Google no longer allows access.");
  });

  it("cancels from its own button, and not from Escape", () => {
    const onClose = vi.fn();
    render(<SheetCheckDialog {...quiet} run={run({ step: "comparing" })} onClose={onClose} onReview={noop} />);
    fireEvent.keyDown(document.activeElement ?? document.body, { key: "Escape" });
    expect(onClose).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("asks what it could not place, and sends back only what was answered", () => {
    const onAnswer = vi.fn();
    const onSkipQuestions = vi.fn();
    render(
      <SheetCheckDialog
        run={run({
          step: null,
          outcome: { kind: "pending", count: 2 },
          questions: [
            { question: "Is “trabajo 2” Experian?", options: ["Yes", "No, another job"] },
            { question: "What is “créditos”?", options: [] },
          ],
        })}
        onClose={noop}
        onReview={noop}
        onAnswer={onAnswer}
        onSkipQuestions={onSkipQuestions}
      />
    );
    expect(screen.getByText("A few questions about your spreadsheet")).toBeTruthy();
    const again = screen.getByRole("button", { name: "Compare again" });
    expect(again).toHaveProperty("disabled", true);

    fireEvent.click(screen.getByRole("radio", { name: "Yes" }));
    fireEvent.click(again);
    expect(onAnswer).toHaveBeenCalledWith([{ question: "Is “trabajo 2” Experian?", answer: "Yes" }]);

    fireEvent.change(screen.getByLabelText("What is “créditos”? In your own words"), {
      target: { value: "My debt payments" },
    });
    fireEvent.click(again);
    expect(onAnswer).toHaveBeenLastCalledWith([
      { question: "Is “trabajo 2” Experian?", answer: "Yes" },
      { question: "What is “créditos”?", answer: "My debt payments" },
    ]);

    fireEvent.click(screen.getByRole("button", { name: "Skip" }));
    expect(onSkipQuestions).toHaveBeenCalled();
  });
});
