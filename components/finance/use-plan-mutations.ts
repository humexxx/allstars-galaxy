"use client";

import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { toast } from "sonner";

import {
  addPlanDebtAction,
  addPlanExpenseAction,
  addPlanIncomeAction,
  createScenarioAction,
  deleteLineOverrideAction,
  deletePlanDebtAction,
  deletePlanExpenseAction,
  deletePlanIncomeAction,
  setMainPlanAction,
  updatePlanAction,
  updatePlanDebtAction,
  updatePlanExpenseAction,
  updatePlanIncomeAction,
  upsertLineOverrideAction,
} from "@/app/actions/finance-plans";
import { runAction } from "@/lib/actions/run";
import type { ActionResult } from "@/lib/actions/safe";
import type { DebtStrategy, FinancePlanWithLines } from "@/types/finance";

import { planUpdatePayload } from "@/lib/finance/plan-update-payload";

/** What a mutation hands to `wrap`: any server action's result. */
export type Wrap = <T>(fn: () => Promise<ActionResult<T>>) => Promise<void>;

/** For fire-and-forget calls to `wrap`, which has already toasted a failure. */
export function settle(promise: Promise<void>): void {
  promise.catch(() => undefined);
}

type Input<A extends (planId: string, input: never) => unknown> = Parameters<A>[1];
type Patch<A extends (planId: string, input: never) => unknown> = Omit<Parameters<A>[1], "id">;

export type PlanMutations = {
  wrap: Wrap;
  isPending: boolean;
  addIncome: (input: Input<typeof addPlanIncomeAction>) => Promise<void>;
  updateIncome: (id: string, input: Patch<typeof updatePlanIncomeAction>) => Promise<void>;
  deleteIncome: (id: string) => Promise<void>;
  addExpense: (input: Input<typeof addPlanExpenseAction>) => Promise<void>;
  updateExpense: (id: string, input: Patch<typeof updatePlanExpenseAction>) => Promise<void>;
  deleteExpense: (id: string) => Promise<void>;
  addDebt: (input: Input<typeof addPlanDebtAction>) => Promise<void>;
  updateDebt: (id: string, input: Patch<typeof updatePlanDebtAction>) => Promise<void>;
  deleteDebt: (id: string) => Promise<void>;
  upsertOverride: (input: Input<typeof upsertLineOverrideAction>) => Promise<void>;
  deleteOverride: (input: Input<typeof deleteLineOverrideAction>) => Promise<void>;
  changeStrategy: (next: DebtStrategy) => Promise<void>;
  /** Spins off a linked what-if copy of the plan and jumps straight into it. */
  createScenario: () => Promise<void>;
  detachFromBase: () => Promise<void>;
  makeMain: () => Promise<void>;
};

/**
 * Every server action the plan page runs, through one `wrap`: the one place a
 * mutation's failure is announced. It rejects so the caller can keep its
 * dialog open, and callers must not toast again. It settles even when the
 * action itself throws (a dropped connection), or a form's "Saving…" would
 * never clear.
 */
export function usePlanMutations(plan: FinancePlanWithLines): PlanMutations {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();

  const wrap: Wrap = (fn) =>
    new Promise<void>((resolve, reject) => {
      startTransition(async () => {
        try {
          // An async call turns a synchronous throw into a rejection, which
          // runAction then toasts like any other failure.
          await runAction((async () => fn())(), { failure: "Failed to save changes", throwOnFailure: true });
          resolve();
        } catch (err) {
          reject(err);
        }
      });
    });

  return {
    wrap,
    isPending,
    addIncome: (input) => wrap(() => addPlanIncomeAction(plan.id, input)),
    updateIncome: (id, input) => wrap(() => updatePlanIncomeAction(plan.id, { id, ...input })),
    deleteIncome: (id) => wrap(() => deletePlanIncomeAction(plan.id, id)),
    addExpense: (input) => wrap(() => addPlanExpenseAction(plan.id, input)),
    updateExpense: (id, input) => wrap(() => updatePlanExpenseAction(plan.id, { id, ...input })),
    deleteExpense: (id) => wrap(() => deletePlanExpenseAction(plan.id, id)),
    addDebt: (input) => wrap(() => addPlanDebtAction(plan.id, input)),
    updateDebt: (id, input) => wrap(() => updatePlanDebtAction(plan.id, { id, ...input })),
    deleteDebt: (id) => wrap(() => deletePlanDebtAction(plan.id, id)),
    upsertOverride: (input) => wrap(() => upsertLineOverrideAction(plan.id, input)),
    deleteOverride: (input) => wrap(() => deleteLineOverrideAction(plan.id, input)),
    changeStrategy: (next) => wrap(() => updatePlanAction({ ...planUpdatePayload(plan), debtStrategy: next })),
    createScenario: () =>
      wrap(async () => {
        const result = await createScenarioAction(plan.id, `${plan.name} (scenario)`);
        if (result.success) {
          toast.success("Scenario created");
          router.push(`/portal/finance/plans/${result.data.id}`);
        }
        return result;
      }),
    detachFromBase: () =>
      wrap(async () => {
        const result = await updatePlanAction({ ...planUpdatePayload(plan), basedOnPlanId: null });
        if (result.success) toast.success("Detached from base plan");
        return result;
      }),
    makeMain: () =>
      wrap(async () => {
        const result = await setMainPlanAction(plan.id);
        if (result.success) toast.success(`${plan.name} is now your main plan`);
        return result;
      }),
  };
}
