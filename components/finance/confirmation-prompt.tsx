"use client";

import { ConfirmationDialog } from "./confirmation-dialog";
import { useConfirmationPromptOnPage, useDailyConfirmation } from "./confirmation-due";
import type { FinancePlanDebt } from "@/types/finance";

type ConfirmationPromptProps = {
  planId: string;
  planName: string;
  monthLabel: string;
  projected: {
    savings: number;
    investments: number;
    debts: Array<{ debtId: string; name: string; balance: number }>;
  };
  debts: FinancePlanDebt[];
};

/**
 * The dashboard's confirmation dialog, rendered only while the main plan's
 * period is due: it opens by itself once a day (`useDailyConfirmation`), and
 * from the card's warning button whenever asked.
 */
export function ConfirmationPrompt(props: ConfirmationPromptProps) {
  const daily = useDailyConfirmation(props.planId, true);
  useConfirmationPromptOnPage(daily.show);

  // Mounted only while open: the dialog seeds its inputs from props once.
  if (!daily.open) return null;
  return (
    <ConfirmationDialog
      open
      onOpenChange={(next) => {
        if (!next) daily.close();
      }}
      onSkip={daily.dismissForToday}
      onSaved={daily.dismissForToday}
      planId={props.planId}
      planName={props.planName}
      monthLabel={props.monthLabel}
      projected={props.projected}
      debts={props.debts}
    />
  );
}
