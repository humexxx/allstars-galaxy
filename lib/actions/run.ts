import { toast } from "sonner";

import type { ActionResult } from "./safe";

type RunActionSuccess<T> = { ok: true; data: T | undefined; message?: string };

export type RunActionOutcome<T> = RunActionSuccess<T> | { ok: false };

type RunActionMessages = {
  success?: string;
  failure: string;
  throwOnFailure?: boolean;
};

/** What `runAction` throws in `throwOnFailure` mode, after it has toasted. */
export class ActionFailedError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ActionFailedError";
  }
}

/**
 * The client half of the `{ success, error }` envelope in `safe.ts`.
 *
 * Server actions report failure in their return value; only an unhandled
 * exception throws. Awaiting one and then announcing success — the pattern
 * this replaces — makes a rejected mutation look like it worked: a green
 * toast, a closed dialog, and nothing saved. The user finds out on reload.
 * A thrown action awaited inside an async transition is worse: React hands
 * it to the nearest error boundary and the page blanks instead of toasting.
 *
 * Returns whether the action succeeded so the caller can decide what to close.
 * With `throwOnFailure` it toasts and then throws `ActionFailedError`, for a
 * caller (a form, a promise another component awaits) that must reject.
 */
export async function runAction<T = void>(
  call: Promise<ActionResult<T>>,
  messages: RunActionMessages & { throwOnFailure: true }
): Promise<RunActionSuccess<T>>;
export async function runAction<T = void>(
  call: Promise<ActionResult<T>>,
  messages: RunActionMessages
): Promise<RunActionOutcome<T>>;
export async function runAction<T = void>(
  call: Promise<ActionResult<T>>,
  messages: RunActionMessages
): Promise<RunActionOutcome<T>> {
  let error: string;
  try {
    const result = await call;
    if (result.success) {
      if (messages.success) toast.success(messages.success);
      return {
        ok: true,
        data: "data" in result ? (result.data as T) : undefined,
        ...(result.message ? { message: result.message } : {}),
      };
    }
    error = result.error || messages.failure;
  } catch {
    error = messages.failure;
  }
  toast.error(error);
  if (messages.throwOnFailure) throw new ActionFailedError(error);
  return { ok: false };
}
