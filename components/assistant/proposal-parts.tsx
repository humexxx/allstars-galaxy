import { ArrowRight, Check } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { Mono, Text } from "@/components/ui/typography";
import { cn } from "@/lib/utils";

import type { ProposalState } from "./proposal";

/** What became of a proposal, once it was decided. */
export function ProposalBadge({ state }: { state: ProposalState }): React.ReactElement | null {
  if (state === "applied") return <Badge variant="success">Applied</Badge>;
  if (state === "cancelled") return <Badge variant="outline">Discarded</Badge>;
  return null;
}

/** Why the last try at a proposal failed. */
export function ProposalError({ error }: { error?: string }): React.ReactElement | null {
  if (!error) return null;
  return (
    <Text variant="small" role="alert" className="text-destructive">
      {error}
    </Text>
  );
}

/** Discard and Apply, while the proposal still waits on the user. */
export function ProposalActions({
  state,
  onApply,
  onCancel,
}: {
  state: ProposalState;
  onApply: () => void;
  onCancel: () => void;
}): React.ReactElement | null {
  if (state !== "open" && state !== "applying") return null;
  return (
    <div className="flex justify-end gap-2">
      {/* Outlined, as Cancel is beside every Save in the app: bare text
          next to the filled Apply read as a label, not its other half. */}
      <Button size="sm" variant="outline" onClick={onCancel} disabled={state === "applying"}>
        Discard
      </Button>
      <Button size="sm" onClick={onApply} disabled={state === "applying"}>
        {state === "applying" ? <Spinner /> : <Check />}
        Apply
      </Button>
    </div>
  );
}

/** One figure of a `dl`, before → after; only after when it stays the same or there was none before. */
export function OutlookRow({
  label,
  before,
  after,
  tone,
}: {
  label: string;
  before: string | null;
  after: string;
  /** The text colour of the figure after. */
  tone?: string;
}): React.ReactElement {
  const changed = before !== null && before !== after;
  return (
    <div className="flex items-baseline justify-between gap-3">
      <Text asChild variant="small">
        <dt>{label}</dt>
      </Text>
      <dd className="flex min-w-0 items-baseline gap-1 text-right">
        {changed && (
          <>
            <Mono className="text-xs text-muted-foreground line-through">{before}</Mono>
            <ArrowRight className="size-3 shrink-0 text-muted-foreground" aria-label="becomes" />
          </>
        )}
        <Mono className={cn("text-xs", changed && "font-semibold", tone)}>{after}</Mono>
      </dd>
    </div>
  );
}
