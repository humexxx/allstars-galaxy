"use client";

import { useState } from "react";
import { Check, X } from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import { Text } from "@/components/ui/typography";
import { cn } from "@/lib/utils";
import type { PlanSheetAnswer, PlanSheetQuestion } from "@/types/plan-sheet";

export type SheetCheckStep = "choosing" | "attaching" | "reading" | "comparing";

/** How a finished check came out. */
export type SheetCheckOutcome =
  | { kind: "pending"; count: number }
  | { kind: "up-to-date" }
  /** Another tab is already checking this sheet. */
  | { kind: "busy" };

/** A check as the wizard follows it, from the first step to how it ended. */
export type SheetCheckRun = {
  /** The spreadsheet's name, once known. */
  name: string | null;
  /** The run starts by attaching the sheet; a plain Check now does not. */
  withAttach: boolean;
  /** The run starts in Google's file picker, before there is a sheet to attach. */
  withChoose?: boolean;
  /** The step in progress; null once the run has ended. */
  step: SheetCheckStep | null;
  /** What the read found, once it is read. */
  read: { tabs: number; rows: number } | null;
  outcome: SheetCheckOutcome | null;
  /** What the comparison could not place and asks about, before the outcome is shown. */
  questions?: PlanSheetQuestion[];
  /** Why it stopped, and at which step. */
  failure: { at: SheetCheckStep; message: string } | null;
};

const ORDER: SheetCheckStep[] = ["choosing", "attaching", "reading", "comparing"];

const COPY: Record<SheetCheckStep, { doing: string; done: string; hint: string }> = {
  choosing: {
    doing: "Choosing a spreadsheet",
    done: "Spreadsheet chosen",
    hint: "Pick it in Google's window. Only the file you choose is shared with the app.",
  },
  attaching: {
    doing: "Attaching the spreadsheet",
    done: "Spreadsheet attached",
    hint: "Making sure the plan can read it.",
  },
  reading: {
    doing: "Reading the spreadsheet",
    done: "Spreadsheet read",
    hint: "Every visible tab, as it is right now.",
  },
  comparing: {
    doing: "Comparing it with your plan",
    done: "Compared with your plan",
    hint: "Matching incomes, expenses, debts and balances to the plan's lines. This is the long step: usually under a minute.",
  },
};

type StepState = "waiting" | "active" | "done" | "failed";

function stateOf(run: SheetCheckRun, step: SheetCheckStep): StepState {
  if (run.failure) {
    if (run.failure.at === step) return "failed";
    return ORDER.indexOf(step) < ORDER.indexOf(run.failure.at) ? "done" : "waiting";
  }
  if (run.step === null) return "done";
  if (run.step === step) return "active";
  return ORDER.indexOf(step) < ORDER.indexOf(run.step) ? "done" : "waiting";
}

function plural(n: number, word: string): string {
  return `${n} ${word}${n === 1 ? "" : "s"}`;
}

function detailOf(run: SheetCheckRun, step: SheetCheckStep, state: StepState): string | null {
  if (state === "failed") return run.failure?.message ?? null;
  if (state === "active") return COPY[step].hint;
  if (state === "done" && step === "reading" && run.read) {
    return `${plural(run.read.tabs, "tab")}, ${plural(run.read.rows, "row")} with content.`;
  }
  if (state === "done" && step === "comparing" && run.outcome) {
    if (run.outcome.kind === "pending") return `${plural(run.outcome.count, "difference")} found.`;
    if (run.outcome.kind === "up-to-date") return "Nothing differs.";
  }
  return null;
}

function ending(run: SheetCheckRun): { title: string; text: string } {
  if (run.failure) return { title: "The check stopped", text: "Nothing in your plan changed." };
  switch (run.outcome?.kind) {
    case "pending":
      return {
        title: `Your spreadsheet has ${plural(run.outcome.count, "change")} for the plan`,
        text: "Review them and choose which ones the plan should take.",
      };
    case "up-to-date":
      return {
        title: "Your plan matches the spreadsheet",
        text: "It will be checked again whenever the spreadsheet changes.",
      };
    case "busy":
      return {
        title: "A check is already running",
        text: "Another window started one. Give it a minute and look again.",
      };
    default:
      return { title: "Checking your spreadsheet", text: "" };
  }
}

/**
 * What the comparison could not place, for the user to say: an answer picked
 * from the ones offered or written in their own words. Unanswered questions
 * are simply not sent.
 */
function SheetQuestions({
  questions,
  onAnswer,
  onSkip,
}: {
  questions: PlanSheetQuestion[];
  onAnswer: (answers: PlanSheetAnswer[]) => void;
  onSkip: () => void;
}): React.ReactElement {
  const [given, setGiven] = useState<Record<number, string>>({});
  const answers = questions.flatMap((q, i) => {
    const answer = (given[i] ?? "").trim();
    return answer ? [{ question: q.question, answer }] : [];
  });
  return (
    <>
      <ol className="flex flex-col gap-5">
        {questions.map((q, i) => (
          <li key={q.question} className="flex flex-col gap-2">
            <Text weight="medium" id={`sheet-question-${i}`}>
              {q.question}
            </Text>
            {q.options.length > 0 && (
              <div role="radiogroup" aria-labelledby={`sheet-question-${i}`} className="flex flex-wrap gap-2">
                {q.options.map((option) => (
                  <Button
                    key={option}
                    type="button"
                    size="sm"
                    role="radio"
                    aria-checked={given[i] === option}
                    variant={given[i] === option ? "secondary" : "outline"}
                    className="h-auto min-h-8 py-1.5 whitespace-normal"
                    onClick={() => setGiven((g) => ({ ...g, [i]: g[i] === option ? "" : option }))}
                  >
                    {option}
                  </Button>
                ))}
              </div>
            )}
            <Input
              aria-label={`${q.question} In your own words`}
              placeholder="Or in your own words"
              maxLength={200}
              value={q.options.includes(given[i] ?? "") ? "" : (given[i] ?? "")}
              onChange={(event) => setGiven((g) => ({ ...g, [i]: event.target.value }))}
            />
          </li>
        ))}
      </ol>
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onSkip}>
          Skip
        </Button>
        <Button type="button" disabled={answers.length === 0} onClick={() => onAnswer(answers)}>
          Compare again
        </Button>
      </DialogFooter>
    </>
  );
}

/**
 * A spreadsheet check, step by step: attaching it (the first time), reading
 * it, comparing it with the plan, what it needs to ask, and how it came out. The comparison is a
 * model call of most of a minute, and a bare spinner for that long reads as a
 * hang. It closes only by its own buttons, and closing it while it runs
 * cancels the check (`onClose`).
 */
export function SheetCheckDialog({
  run,
  onClose,
  onReview,
  onAnswer,
  onSkipQuestions,
}: {
  run: SheetCheckRun;
  onClose: () => void;
  onReview: () => void;
  /** Keeps the answers and compares the sheet again with them. */
  onAnswer: (answers: PlanSheetAnswer[]) => void;
  /** Leaves the questions unanswered and goes on to how the check came out. */
  onSkipQuestions: () => void;
}): React.ReactElement {
  const running = run.step !== null && !run.failure;
  const choosing = running && run.step === "choosing";
  const steps = ORDER.filter(
    (step) => (step !== "choosing" || run.withChoose) && (step !== "attaching" || run.withAttach)
  );
  const end = ending(run);
  const asking = !running && !run.failure && (run.questions?.length ?? 0) > 0;

  return (
    // Google's picker is a window of its own above this one: a modal dialog
    // would keep the pointer and the focus from ever reaching it.
    <Dialog
      open
      modal={!choosing}
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
    >
      {/* Only its own buttons close it: while it runs, closing is cancelling,
          and that should never happen from a stray click beside it. */}
      <DialogContent
        className="sm:max-w-md"
        onInteractOutside={(event) => event.preventDefault()}
        onEscapeKeyDown={(event) => event.preventDefault()}
      >
        <DialogHeader>
          <DialogTitle>
            {choosing
              ? "Choose a spreadsheet"
              : running
              ? "Checking your spreadsheet"
              : asking
              ? "A few questions about your spreadsheet"
              : end.title}
          </DialogTitle>
          <DialogDescription>
            {choosing
              ? "The plan checks the one you choose as soon as it is attached."
              : running
              ? run.name
                ? `“${run.name}” is being checked against your plan. Closing this cancels the check.`
                : "Closing this cancels the check."
              : asking
              ? "Some of it could be read more than one way. Your answers are remembered for this spreadsheet."
              : end.text}
          </DialogDescription>
        </DialogHeader>

        {asking ? (
          <SheetQuestions questions={run.questions ?? []} onAnswer={onAnswer} onSkip={onSkipQuestions} />
        ) : (
          <>
            <ol className="flex flex-col gap-4" aria-live="polite">
              {steps.map((step) => {
                const state = stateOf(run, step);
                const detail = detailOf(run, step, state);
                return (
                  <li key={step} className="flex items-start gap-3" data-state={state}>
                    <span
                      aria-hidden="true"
                      className={cn(
                        "mt-0.5 grid size-5 shrink-0 place-items-center rounded-full",
                        state === "done" && "bg-success text-white",
                        state === "failed" && "bg-destructive text-white",
                        state === "waiting" && "border border-dashed border-muted-foreground/40"
                      )}
                    >
                      {state === "done" && <Check className="size-3" />}
                      {state === "failed" && <X className="size-3" />}
                      {state === "active" && <Spinner />}
                    </span>
                    <div className="flex min-w-0 flex-col gap-0.5">
                      <Text weight="medium" className={cn(state === "waiting" && "text-muted-foreground")}>
                        {state === "done" ? COPY[step].done : COPY[step].doing}
                      </Text>
                      {detail && (
                        <Text
                          variant="small"
                          role={state === "failed" ? "alert" : undefined}
                          className={cn(state === "failed" && "text-destructive")}
                        >
                          {detail}
                        </Text>
                      )}
                    </div>
                  </li>
                );
              })}
            </ol>

            <DialogFooter>
              {running ? (
                <Button type="button" variant="outline" onClick={onClose}>
                  Cancel
                </Button>
              ) : run.outcome?.kind === "pending" ? (
                <>
                  <Button type="button" variant="outline" onClick={onClose}>
                    Later
                  </Button>
                  <Button type="button" onClick={onReview}>
                    Review {plural(run.outcome.count, "change")}
                  </Button>
                </>
              ) : (
                <Button type="button" onClick={onClose}>
                  Done
                </Button>
              )}
            </DialogFooter>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
