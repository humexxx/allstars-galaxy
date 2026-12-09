"use client";

import { useEffect, useState, useSyncExternalStore, useTransition } from "react";

import { useRouter } from "next/navigation";
import { ExternalLink, RefreshCw, TriangleAlert } from "lucide-react";
import { toast } from "sonner";

import {
  attachPlanSheetAction,
  detachPlanSheetAction,
  disconnectGoogleAction,
} from "@/app/actions/plan-sheet";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { ConfirmAction } from "@/components/ui/confirm-action";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import { Code, Text } from "@/components/ui/typography";
import { runAction } from "@/lib/actions/run";
import { useReaderTimeZone } from "@/components/reader-time-zone";
import { formatDateTime } from "@/lib/utils/date";
import type { PlanSheetSetup } from "@/types/plan-sheet";

import { GooglePermissionDialog, type GooglePermissionReason } from "./google-permission-dialog";
import { GoogleSheetsMark } from "./google-sheets-mark";
import { SheetReviewDialog } from "./sheet-review-dialog";
import { checkPlanSheet, useSheetReview } from "./use-sheet-review";

/** What the Google sign-in came back with (`?google=` on the plan's page). */
const SIGN_IN_RESULT: Record<string, { ok: boolean; text: string }> = {
  connected: { ok: true, text: "Google connected" },
  failed: { ok: false, text: "Google sign-in did not finish. Try again." },
  unavailable: { ok: false, text: "Google sign-in is not set up on this server." },
  refused: { ok: false, text: "Only the account's owner can connect Google." },
};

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
  const [isPending, startTransition] = useTransition();
  const [checking, setChecking] = useState(false);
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

  // Empty on the server, then this origin: the URI to register is the one being looked at.
  const origin = useSyncExternalStore(
    () => () => undefined,
    () => window.location.origin,
    () => ""
  );
  const redirectUri = `${origin}/api/google/callback`;

  const connectHref = `/api/google/connect?returnTo=${encodeURIComponent(
    `/portal/finance/plans/${planId}?tab=settings`
  )}`;

  const attach = (): void => {
    startTransition(async () => {
      const result = await runAction(attachPlanSheetAction({ planId, link }), {
        success: "Spreadsheet attached",
        failure: "The spreadsheet could not be attached",
      });
      if (result.ok) {
        setLink("");
        await check();
      }
    });
  };

  const check = async (): Promise<void> => {
    setChecking(true);
    const result = await checkPlanSheet(planId, true);
    setChecking(false);
    router.refresh();
    if ("error" in result) toast.error(result.error);
    else if (result.status === "error") toast.error(result.message);
    else if (result.status === "busy") toast.info("A check is already running. Give it a minute.");
    else if (result.status === "up-to-date") toast.success("Your plan matches the spreadsheet");
    else await openReview(planId);
  };

  const busy = isPending || checking;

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

        {!setup.configured && (
          <div className="flex flex-col gap-2 rounded-lg bg-muted/40 p-4">
            <Text weight="medium">Not set up on this server yet</Text>
            <Text variant="small">
              Only admins see this. Attaching a spreadsheet needs a Google sign-in for the app:
            </Text>
            <ol className="flex list-decimal flex-col gap-1 pl-5 text-sm text-muted-foreground">
              <li>In Google Cloud, enable the Google Sheets API.</li>
              <li>
                Create an OAuth client of type “Web application” with the redirect URI{" "}
                <Code>{redirectUri}</Code>
              </li>
              <li>
                Set <Code>GOOGLE_CLIENT_ID</Code> and <Code>GOOGLE_CLIENT_SECRET</Code> in the server&apos;s
                environment, then restart it.
              </li>
            </ol>
          </div>
        )}

        {setup.configured && !setup.connected && !sheet && (
          <div className="flex flex-col gap-3 rounded-lg bg-muted/40 p-4">
            <ol className="flex flex-col gap-1 text-sm">
              <li>
                <span className="font-medium">1. Connect Google</span>
                <span className="text-muted-foreground"> — read-only access to your spreadsheets.</span>
              </li>
              <li className="text-muted-foreground">2. Paste your spreadsheet&apos;s link.</li>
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

        {setup.connected && !sheet && (
          <form
            className="flex flex-wrap items-center gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              attach();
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
          <div className="flex flex-col gap-3">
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
                  ? "Reading the spreadsheet and comparing it with the plan…"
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
                <Button type="button" variant="outline" size="sm" onClick={() => void check()} disabled={busy}>
                  {checking ? <Spinner /> : <RefreshCw />}
                  Check now
                </Button>
              )}
              <ConfirmAction
                title="Remove this spreadsheet from the plan?"
                description="The plan stops checking it. The spreadsheet itself and the plan's entries stay as they are."
                confirmLabel="Remove"
                onConfirm={() =>
                  startTransition(async () => {
                    await runAction(detachPlanSheetAction(planId), {
                      success: "Spreadsheet removed",
                      failure: "The spreadsheet could not be removed",
                    });
                  })
                }
              >
                <Button type="button" variant="ghost" size="sm" disabled={busy}>
                  Remove
                </Button>
              </ConfirmAction>
            </div>
          </div>
        )}

        {setup.connected && (
          <Text variant="small" className="flex flex-wrap items-center gap-x-2">
            Connected{setup.googleEmail ? ` as ${setup.googleEmail}` : " to Google"}
            <ConfirmAction
              title="Disconnect Google?"
              description="The app loses access to your spreadsheets. Any spreadsheet attached to a plan stays attached but cannot be checked until you connect again."
              confirmLabel="Disconnect"
              onConfirm={() =>
                startTransition(async () => {
                  await runAction(disconnectGoogleAction(), {
                    success: "Google disconnected",
                    failure: "Google could not be disconnected",
                  });
                })
              }
            >
              <button
                type="button"
                className="rounded-sm underline underline-offset-4 outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/50"
                disabled={busy}
              >
                Disconnect
              </button>
            </ConfirmAction>
          </Text>
        )}
      </CardContent>

      {review && <SheetReviewDialog key={review.planId} review={review} onClose={closeReview} />}
      {asking && (
        <GooglePermissionDialog reason={asking} connectHref={connectHref} onClose={() => setAsking(null)} />
      )}
    </Card>
  );
}
