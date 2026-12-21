"use client";

import { useState, useTransition } from "react";

import { suggestIntegrationAction } from "@/app/actions/integration-requests";
import { useReaderTimeZone } from "@/components/reader-time-zone";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Field, FieldDescription, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Eyebrow, Text } from "@/components/ui/typography";
import { runAction } from "@/lib/actions/run";
import { formatDay } from "@/lib/utils/date";
import type { IntegrationRequest, IntegrationRequestStatus } from "@/types/integration-requests";

export const STATUS_LABEL: Record<IntegrationRequestStatus, string> = {
  new: "Received",
  planned: "Planned",
  done: "Added",
  declined: "Declined",
};

const STATUS_VARIANT: Record<IntegrationRequestStatus, "secondary" | "info" | "success" | "outline"> = {
  new: "secondary",
  planned: "info",
  done: "success",
  declined: "outline",
};

export function SuggestIntegrationDialog({
  open,
  onOpenChange,
  initialName = "",
  suggestions,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** What was searched, when the dialog is opened from "Nothing matches". */
  initialName?: string;
  suggestions: IntegrationRequest[];
}): React.ReactElement {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <SuggestForm
          initialName={initialName}
          suggestions={suggestions}
          onSent={() => onOpenChange(false)}
          onCancel={() => onOpenChange(false)}
        />
      </DialogContent>
    </Dialog>
  );
}

function SuggestForm({
  initialName,
  suggestions,
  onSent,
  onCancel,
}: {
  initialName: string;
  suggestions: IntegrationRequest[];
  onSent: () => void;
  onCancel: () => void;
}): React.ReactElement {
  const [name, setName] = useState(initialName.trim().slice(0, 80));
  const [purpose, setPurpose] = useState("");
  const [url, setUrl] = useState("");
  const [pending, startTransition] = useTransition();

  const submit = (e: React.FormEvent<HTMLFormElement>): void => {
    e.preventDefault();
    startTransition(async () => {
      const result = await runAction(suggestIntegrationAction({ name, purpose, url }), {
        success: "Thanks — suggestion sent",
        failure: "Failed to send the suggestion",
      });
      if (result.ok) onSent();
    });
  };

  return (
    <>
      <DialogHeader>
        <DialogTitle>Suggest an integration</DialogTitle>
        <DialogDescription>Tell us which service you would like to connect, and we will look into it.</DialogDescription>
      </DialogHeader>
      <form id="suggest-integration" onSubmit={submit}>
        <FieldGroup>
          <Field>
            <FieldLabel htmlFor="suggest-name">Service</FieldLabel>
            <Input
              id="suggest-name"
              name="name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Uber Eats"
              maxLength={80}
              autoComplete="off"
              required
            />
          </Field>
          <Field>
            <FieldLabel htmlFor="suggest-purpose">What would it do for you?</FieldLabel>
            <Textarea
              id="suggest-purpose"
              name="purpose"
              value={purpose}
              onChange={(e) => setPurpose(e.target.value)}
              placeholder="Optional"
              maxLength={500}
              rows={3}
            />
          </Field>
          <Field>
            <FieldLabel htmlFor="suggest-url">Link</FieldLabel>
            <Input
              id="suggest-url"
              name="url"
              type="url"
              inputMode="url"
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              placeholder="https://"
              aria-describedby="suggest-url-hint"
            />
            <FieldDescription id="suggest-url-hint">Optional. The service&apos;s website.</FieldDescription>
          </Field>
        </FieldGroup>
      </form>
      <DialogFooter>
        <Button type="button" variant="ghost" onClick={onCancel} disabled={pending}>
          Cancel
        </Button>
        <Button type="submit" form="suggest-integration" disabled={pending || name.trim() === ""}>
          {pending ? "Sending…" : "Send suggestion"}
        </Button>
      </DialogFooter>
      {suggestions.length > 0 && <PastSuggestions suggestions={suggestions} />}
    </>
  );
}

function PastSuggestions({ suggestions }: { suggestions: IntegrationRequest[] }): React.ReactElement {
  const timeZone = useReaderTimeZone();
  return (
    <section aria-labelledby="past-suggestions" className="flex flex-col gap-2 border-t pt-4">
      <Eyebrow asChild>
        <h3 id="past-suggestions">Your suggestions</h3>
      </Eyebrow>
      <ul className="flex max-h-40 flex-col gap-2 overflow-y-auto">
        {suggestions.map((s) => (
          <li key={s.id} className="flex items-center gap-2">
            <Text as="span" className="min-w-0 flex-1 truncate">
              {s.name}
            </Text>
            <Text as="span" variant="small" className="shrink-0">
              {formatDay(s.createdAt, timeZone)}
            </Text>
            <Badge variant={STATUS_VARIANT[s.status]}>{STATUS_LABEL[s.status]}</Badge>
          </li>
        ))}
      </ul>
    </section>
  );
}
