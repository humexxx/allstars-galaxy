import "server-only";

import { createBoardTask, deleteBoardTask, getNextTaskOrder, initializeDefaultColumns } from "@/lib/services/board-service";
import { isModuleEnabled } from "@/lib/services/module-access-service";

/**
 * Writes an appointment as a task on its day's board, in the first column
 * that is not Done. The time is in the title and the task has no due date: a
 * due instant is drawn in the reader's zone, which can be another day than
 * the shop's. Answers the task's id, or null when the account does not have
 * the board.
 */
export async function putAppointmentOnBoard(
  userId: string,
  appointment: { title: string; description: string; day: string }
): Promise<string | null> {
  if (!(await isModuleEnabled(userId, "board"))) return null;
  const columns = await initializeDefaultColumns(userId);
  const column = columns.find((c) => !c.isDone) ?? columns[0];
  if (!column) return null;
  const order = await getNextTaskOrder(column.id, userId, appointment.day);
  const task = await createBoardTask(userId, {
    columnId: column.id,
    boardDate: appointment.day,
    title: appointment.title,
    description: appointment.description,
    order,
  });
  return task.id;
}

export async function takeAppointmentOffBoard(userId: string, taskId: string): Promise<void> {
  await deleteBoardTask(taskId, userId);
}
