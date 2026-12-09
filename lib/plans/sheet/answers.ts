import type { PlanSheetAnswer } from "@/types/plan-sheet";

/** How many answers a sheet keeps: the newest, since an old one about a column long gone helps nobody. */
const MAX_ANSWERS = 30;

/** The sheet's answers with the new ones added, a question answered again replacing its old answer. */
export function mergeAnswers(kept: string[], added: readonly PlanSheetAnswer[]): string[] {
  if (added.length === 0) return kept;
  const asked = new Set(added.map((a) => `${a.question}: `));
  return [
    ...kept.filter((line) => ![...asked].some((question) => line.startsWith(question))),
    ...added.map((a) => `${a.question}: ${a.answer}`),
  ].slice(-MAX_ANSWERS);
}
