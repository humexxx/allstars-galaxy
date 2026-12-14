"use client";

import { useEffect, useRef, useState, useTransition } from "react";

import { useRouter } from "next/navigation";
import {
  ExternalLink,
  FolderSearch,
  MoreHorizontal,
  RefreshCw,
  Replace,
  Trash2,
  TriangleAlert,
  Unplug,
} from "lucide-react";
import { toast } from "sonner";

import {
  attachPlanSheetAction,
  detachPlanSheetAction,
  disconnectGoogleAction,
} from "@/app/actions/plan-sheet";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import { Text } from "@/components/ui/typography";
import { runAction } from "@/lib/actions/run";
import { useReaderTimeZone } from "@/components/reader-time-zone";
import { formatDateTime } from "@/lib/utils/date";
import type { PlanSheetAnswer, PlanSheetSetup } from "@/types/plan-sheet";

import { GooglePermissionDialog, type GooglePermissionReason } from "./google-permission-dialog";
import { pickSpreadsheet, type PickerAccess } from "./google-picker";
import { GoogleSheetsMark } from "./google-sheets-mark";
import {
  SheetCheckDialog,
  type SheetCheckOutcome,
  type SheetCheckRun,
  type SheetCheckStep,
} from "./sheet-check-dialog";
import { SheetReviewDialog } from "./sheet-review-dialog";
import { checkPlanSheet, useSheetReview } from "./use-sheet-review";

/** What the Google sign-in came back with (`?google=` on the plan's page). */
const SIGN_IN_RESULT: Record<string, { ok: boolean; text: string }> = {
  connected: { ok: true, text: "Google connected. Now choose your spreadsheet." },
  failed: { ok: false, text: "Google sign-in did not finish. Try again." },
  unavailable: { ok: false, text: "Google sign-in is not set up on this server." },
  refused: { ok: false, text: "Only the account's owner can connect Google." },
};

/** What Google's picker opens with, from the server; `reconnect` when the link must be made again. */
async function pickerAccess(): Promise<PickerAccess | { error: string } | { reconnect: true }> {
  try {
    const response = await fetch("/api/google/picker-token", { method: "POST" });
    const body = (await response.json()) as PickerAccess | { error: string; reconnect?: boolean };
    if (response.ok && "accessToken" in body) return body;
    if ("reconnect" in body && body.reconnect) return { reconnect: true };
    return { error: "error" in body ? body.error : "Google could not be reached. Try again." };
  } catch {
    return { error: "Google could not be reached. Try again." };
  }
}

/** A sign-in that came back short reopens the explanation, saying what was missing. */
function explainedResult(result: string | undefined): GooglePermissionReason | null {
  return result === "scope" || result === "denied" ? result : null;
}

/**
 * The plan's link to a Google Sheets spreadsheet the user keeps their finances
 * in: connect Google, attach the sheet, and from then on check it for
 * differences — by itself when the dashboard or Plans opens, or from here.
 */
export function PlanSheetCard({
  planId,
  setup,
  signInResult,
}: {
  planId: string;
  setup: PlanSheetSetup;
  /** `?google=` as the sign-in left it; announced once. */
  signInResult?: string;
}): React.ReactElement {
  const router = useRouter();
  const timeZone = useReaderTimeZone();
  const [link, setLink] = useState("");
  // Without the picker, changing the spreadsheet brings the link field back.
  const [changing, setChanging] = useState(false);
  const [isPending, startTransition] = useTransition();
  // The picker is opening: a moment, shown on the button itself.
  const [run, setRun] = useState<SheetCheckRun | null>(null);
  const [confirming, setConfirming] = useState<"remove" | "disconnect" | null>(null);
  // The run in progress: what its Cancel aborts, and a number that tells a
  // step finishing late that its run is no longer the one on screen.
  const abortRef = useRef<AbortController | null>(null);
  const runIdRef = useRef(0);
  const checking = run !== null && run.step !== null && !run.failure;
  const { review, openReview, closeReview } = useSheetReview();
  const [asking, setAsking] = useState<GooglePermissionReason | null>(() => explainedResult(signInResult));
  const { sheet } = setup;
  const needsGoogle = sheet?.needsGoogle === true;

  useEffect(() => {
    if (!signInResult) return;
    const result = SIGN_IN_RESULT[signInResult];
    if (result?.ok) toast.success(result.text);
    else if (result) toast.error(result.text);
    // Announced once: without the parameter a reload stays quiet.
    router.replace(`/portal/finance/plans/${planId}?tab=settings`, { scroll: false });
  }, [signInResult, planId, router]);

  const connectHref = `/api/google/connect?returnTo=${encodeURIComponent(
    `/portal/finance/plans/${planId}?tab=settings`
  )}`;

  const fail = (at: SheetCheckStep, message: string): void => {
    setRun((r) => (r ? { ...r, failure: { at, message } } : r));
  };

  /** Reads the sheet and compares it, reporting each step to the wizard. */
  const runCheck = async (answers?: PlanSheetAnswer[]): Promise<void> => {
    const controller = new AbortController();
    abortRef.current = controller;
    let at: SheetCheckStep = "reading";
    const result = await checkPlanSheet(
      planId,
      true,
      (stage) => {
        at = stage.stage;
        setRun((r) =>
          r
            ? { ...r, step: stage.stage, read: stage.stage === "comparing" ? { tabs: stage.tabs, rows: stage.rows } : r.read }
            : r
        );
      },
      controller.signal,
      answers
    );
    if (controller.signal.aborted) return;
    router.refresh();
    if ("error" in result) return fail(at, result.error);
    if (result.status === "error") return fail(at, result.message);
    const outcome: SheetCheckOutcome =
      result.status === "pending"
        ? { kind: "pending", count: result.sheet.pendingCount }
        : { kind: result.status };
    const questions = "questions" in result ? result.questions : undefined;
    setRun((r) => (r ? { ...r, step: null, outcome, questions, name: result.sheet.title ?? r.name } : r));
    // Questions come first: their answers may change what there is to review.
    if (questions?.length) return;
    await showOutcome(outcome);
  };

  /** Changes found go straight on to their review; anything else stays as the wizard's last word. */
  const showOutcome = async (outcome: SheetCheckOutcome | null): Promise<void> => {
    if (outcome?.kind !== "pending") return;
    // Changes found: straight on to their review. If it cannot be opened the
    // wizard stays, with its own button to try again.
    const id = runIdRef.current;
    if ((await openReview(planId)) && runIdRef.current === id) setRun(null);
  };

  const start = (name: string | null, from: SheetCheckStep): number => {
    setRun({
      name,
      withChoose: from === "choosing",
      withAttach: from !== "reading",
      step: from,
      read: null,
      outcome: null,
      failure: null,
    });
    runIdRef.current += 1;
    return runIdRef.current;
  };

  /**
   * Stops the run on screen. The read and the model call are aborted on the
   * server through the request; attaching is one short write and is let
   * finish, so a sheet cancelled there stays attached, unchecked.
   */
  const cancel = (): void => {
    runIdRef.current += 1;
    abortRef.current?.abort();
    abortRef.current = null;
    setRun(null);
    router.refresh();
  };

  /** Attaches the spreadsheet `link` names, then checks it: the wizard's whole run. */
  const attachAndCheck = async (link: string, name: string | null, chosenIn?: number): Promise<boolean> => {
    const id = chosenIn ?? start(name, "attaching");
    if (chosenIn !== undefined) setRun((r) => (r ? { ...r, step: "attaching", name } : r));
    let attached: Awaited<ReturnType<typeof attachPlanSheetAction>>;
    try {
      attached = await attachPlanSheetAction({ planId, link });
    } catch {
      fail("attaching", "The spreadsheet could not be attached");
      return false;
    }
    if (!attached.success) {
      fail("attaching", attached.error || "The spreadsheet could not be attached");
      return false;
    }
    router.refresh();
    if (runIdRef.current !== id) return true;
    setRun((r) => (r ? { ...r, step: "reading", name: attached.data.title ?? r.name } : r));
    await runCheck();
    return true;
  };

  // Not a transition: each step changes what is on screen, and a transition
  // would hold all of that back until the last one.
  const choose = async (): Promise<void> => {
    const id = start(null, "choosing");
    const access = await pickerAccess();
    if (runIdRef.current !== id) return;
    if ("reconnect" in access) {
      setRun(null);
      router.refresh();
      setAsking("reconnect");
      return;
    }
    if ("error" in access) return fail("choosing", access.error);
    let picked: Awaited<ReturnType<typeof pickSpreadsheet>> = null;
    try {
      picked = await pickSpreadsheet(access);
    } catch {
      return fail("choosing", "Google's file picker could not be opened. Try again.");
    }
    if (runIdRef.current !== id) return;
    if (picked) await attachAndCheck(picked.id, picked.name, id);
    else setRun(null);
  };

  const attach = async (): Promise<void> => {
    if (await attachAndCheck(link, null)) {
      setLink("");
      setChanging(false);
    }
  };

  const check = (): void => {
    start(sheet?.title ?? null, "reading");
    void runCheck();
  };

  const answer = (answers: PlanSheetAnswer[]): void => {
    start(run?.name ?? sheet?.title ?? null, "reading");
    void runCheck(answers);
  };

  const skipQuestions = (): void => {
    const outcome = run?.outcome ?? null;
    setRun((r) => (r ? { ...r, questions: undefined } : r));
    void showOutcome(outcome);
  };

  // Leaving the page with a check running stops it, as closing its dialog does.
  useEffect(() => () => abortRef.current?.abort(), []);

  const busy = isPending || checking;

  const remove = (): void => {
    startTransition(async () => {
      await runAction(detachPlanSheetAction(planId), {
        success: "Spreadsheet removed",
        failure: "The spreadsheet could not be removed",
      });
    });
  };

  const disconnect = (): void => {
    startTransition(async () => {
      await runAction(disconnectGoogleAction(), {
        success: "Google disconnected",
        failure: "Google could not be disconnected",
      });
    });
  };

  return (
    <Card>
      <CardContent className="flex flex-col gap-4">
        <div className="flex items-start gap-3">
          <GoogleSheetsMark className="mt-0.5 size-5" />
          <div className="flex min-w-0 flex-col gap-0.5">
            <Text weight="medium">Google Sheet</Text>
            <Text variant="small">
              Keep your finances in a spreadsheet too? Attach it and the plan checks it for changes: new
              amounts, items and balances are shown to you first, and you choose which ones to take.
            </Text>
          </div>
        </div>

        {!setup.connected && !sheet && (
          <div className="flex flex-col gap-3 rounded-lg bg-muted/40 p-4">
            <ol className="flex flex-col gap-1 text-sm">
              <li>
                <span className="font-medium">1. Connect Google</span>
                <span className="text-muted-foreground">
                  {setup.picker ? " — one permission, for the files you choose." : " — read-only access to your spreadsheets."}
                </span>
              </li>
              <li className="text-muted-foreground">
                2. {setup.picker ? "Choose your spreadsheet." : "Paste your spreadsheet's link."}
              </li>
              <li className="text-muted-foreground">3. Review what it changes in the plan.</li>
            </ol>
            <div>
              <Button type="button" size="sm" onClick={() => setAsking("connect")}>
                Connect Google
              </Button>
            </div>
          </div>
        )}

        {needsGoogle && (
          <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-warning/10 p-4">
            <div className="flex min-w-0 items-start gap-3">
              <TriangleAlert className="mt-0.5 size-4 shrink-0 text-warning" aria-hidden="true" />
              <div className="flex min-w-0 flex-col gap-0.5">
                <Text weight="medium">Google is not connected</Text>
                <Text variant="small">
                  The spreadsheet is still attached, but it cannot be read until you connect again.
                </Text>
              </div>
            </div>
            <Button type="button" size="sm" onClick={() => setAsking("reconnect")}>
              Reconnect Google
            </Button>
          </div>
        )}

        {setup.connected && !sheet && setup.picker && (
          <div>
            <Button type="button" size="sm" onClick={() => void choose()} disabled={busy}>
              {busy ? <Spinner /> : <FolderSearch />}
              Choose a spreadsheet
            </Button>
          </div>
        )}

        {setup.connected && (!sheet || changing) && !setup.picker && (
          <form
            className="flex flex-wrap items-center gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              void attach();
            }}
          >
            <Input
              value={link}
              onChange={(e) => setLink(e.target.value)}
              placeholder="https://docs.google.com/spreadsheets/d/…"
              aria-label="Spreadsheet link"
              className="min-w-0 flex-1 basis-64"
              disabled={busy}
            />
            <Button type="submit" size="sm" disabled={busy || link.trim() === ""}>
              {busy && <Spinner />}
              Attach
            </Button>
          </form>
        )}

        {sheet && (
          <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3">
            <div className="flex min-w-0 flex-col gap-0.5">
              <a
                href={sheet.url}
                target="_blank"
                rel="noreferrer"
                className="inline-flex min-w-0 items-center gap-1.5 text-sm font-medium underline-offset-4 hover:underline"
              >
                <span className="truncate">{sheet.title ?? "Spreadsheet"}</span>
                <ExternalLink className="size-3.5 shrink-0" aria-hidden="true" />
              </a>
              <Text variant="small">
                {checking
                  ? "Checking now…"
                  : sheet.lastCheckedAt
                    ? `Last checked ${formatDateTime(sheet.lastCheckedAt, timeZone)}`
                    : "Not checked yet"}
              </Text>
              {sheet.lastError && !checking && (
                <Text variant="small" role="alert" className="text-destructive">
                  {sheet.lastError}
                </Text>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {sheet.pendingCount > 0 && !needsGoogle && (
                <Button type="button" size="sm" onClick={() => void openReview(planId)} disabled={busy}>
                  Review {sheet.pendingCount} change{sheet.pendingCount === 1 ? "" : "s"}
                </Button>
              )}
              {!needsGoogle && (
                <Button type="button" variant="outline" size="sm" onClick={check} disabled={busy}>
                  {checking ? <Spinner /> : <RefreshCw />}
                  Check now
                </Button>
              )}
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button type="button" variant="ghost" size="icon-sm" aria-label="More options" disabled={busy}>
                    <MoreHorizontal />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-56">
                  {setup.connected && (
                    <DropdownMenuItem onSelect={() => (setup.picker ? void choose() : setChanging((on) => !on))}>
                      <Replace />
                      Change spreadsheet
                    </DropdownMenuItem>
                  )}
                  <DropdownMenuItem variant="destructive" onSelect={() => setConfirming("remove")}>
                    <Trash2 />
                    Remove spreadsheet
                  </DropdownMenuItem>
                  {setup.connected && (
                    <>
                      <DropdownMenuSeparator />
                      {setup.googleEmail && (
                        <DropdownMenuLabel className="text-xs font-normal text-muted-foreground">
                          {setup.googleEmail}
                        </DropdownMenuLabel>
                      )}
                      <DropdownMenuItem onSelect={() => setConfirming("disconnect")}>
                        <Unplug />
                        Disconnect Google
                      </DropdownMenuItem>
                    </>
                  )}
                </DropdownMenuContent>
              </DropdownMenu>
            </div>
          </div>
        )}

        {setup.connected && !sheet && (
          <Text variant="small" className="flex flex-wrap items-center gap-x-2">
            Connected{setup.googleEmail ? ` as ${setup.googleEmail}` : " to Google"}
            <button
              type="button"
              className="rounded-sm underline underline-offset-4 outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/50"
              onClick={() => setConfirming("disconnect")}
              disabled={busy}
            >
              Disconnect
            </button>
          </Text>
        )}
      </CardContent>

      <AlertDialog open={confirming !== null} onOpenChange={(open) => !open && setConfirming(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {confirming === "disconnect" ? "Disconnect Google?" : "Remove this spreadsheet from the plan?"}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {confirming === "disconnect"
                ? "The app loses access to your spreadsheets. Any spreadsheet attached to a plan stays attached but cannot be checked until you connect again."
                : "The plan stops checking it. The spreadsheet itself and the plan's entries stay as they are."}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep it</AlertDialogCancel>
            <AlertDialogAction variant="destructive" onClick={confirming === "disconnect" ? disconnect : remove}>
              {confirming === "disconnect" ? "Disconnect" : "Remove"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      {review && <SheetReviewDialog key={review.planId} review={review} onClose={closeReview} />}
      {run && (
        <SheetCheckDialog
          run={run}
          onClose={() => (checking ? cancel() : setRun(null))}
          onReview={() => {
            setRun(null);
            void openReview(planId);
          }}
          onAnswer={answer}
          onSkipQuestions={skipQuestions}
        />
      )}
      {asking && (
        <GooglePermissionDialog reason={asking} picker={setup.picker} connectHref={connectHref} onClose={() => setAsking(null)} />
      )}
    </Card>
  );
}
