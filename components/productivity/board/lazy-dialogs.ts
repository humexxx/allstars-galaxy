import { deferred } from "@/components/ui/deferred";

/** The board's forms, with zod and react-hook-form behind them: fetched apart from the page. */
export const loadTaskDialog = () => import("./task-dialog");
export const loadCreateColumnDialog = () => import("./create-column-dialog");
export const loadBoardForms = (): Promise<unknown> =>
  Promise.all([loadTaskDialog(), loadCreateColumnDialog()]);

export const TaskDialog = deferred(() => loadTaskDialog().then((mod) => mod.TaskDialog));
export const CreateColumnDialog = deferred(() =>
  loadCreateColumnDialog().then((mod) => mod.CreateColumnDialog)
);
