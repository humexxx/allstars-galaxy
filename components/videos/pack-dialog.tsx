"use client";

import { useState } from "react";

import { createVideoPackAction, updateVideoPackAction } from "@/app/actions/videos";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Field, FieldContent, FieldDescription, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { runAction } from "@/lib/actions/run";
import type { VideoPack } from "@/types/videos";

type Props = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** The pack being edited; none makes a new one. */
  pack?: VideoPack;
  onCreated?: () => void;
};

export function PackDialog({ open, onOpenChange, pack, onCreated }: Props): React.ReactElement {
  // A new form for every opening, so it starts from the pack as it is now, and
  // the same one through the closing, so the dialog does not leave empty.
  const [wasOpen, setWasOpen] = useState(open);
  const [opening, setOpening] = useState(0);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) setOpening(opening + 1);
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <PackForm
          key={opening}
          pack={pack}
          onDone={(created) => {
            onOpenChange(false);
            if (created) onCreated?.();
          }}
        />
      </DialogContent>
    </Dialog>
  );
}

function PackForm({ pack, onDone }: { pack?: VideoPack; onDone: (created: boolean) => void }): React.ReactElement {
  const [name, setName] = useState(pack?.name ?? "");
  const [description, setDescription] = useState(pack?.description ?? "");
  const [isShared, setIsShared] = useState(pack?.isShared ?? false);
  const [saving, setSaving] = useState(false);

  async function submit(event: React.FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    setSaving(true);
    const input = { name, description, isShared };
    const result = pack
      ? await runAction(updateVideoPackAction(pack.id, input), { success: "Pack saved", failure: "Could not save the pack" })
      : await runAction(createVideoPackAction(input), {
          success: "Pack created. Add its channels next.",
          failure: "Could not create the pack",
        });
    setSaving(false);
    if (result.ok) onDone(!pack);
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-6">
      <DialogHeader>
        <DialogTitle>{pack ? "Edit pack" : "New pack"}</DialogTitle>
        <DialogDescription>
          A pack is a set of YouTube channels you follow together, like Finance or Growth.
        </DialogDescription>
      </DialogHeader>
      <FieldGroup>
        <Field>
          <FieldLabel htmlFor="pack-name">Name</FieldLabel>
          <Input
            id="pack-name"
            name="name"
            value={name}
            onChange={(event) => setName(event.target.value)}
            maxLength={60}
            placeholder="Finance"
            autoComplete="off"
            required
          />
        </Field>
        <Field>
          <FieldLabel htmlFor="pack-description">Description (optional)</FieldLabel>
          <Textarea
            id="pack-description"
            name="description"
            value={description}
            onChange={(event) => setDescription(event.target.value)}
            maxLength={200}
            rows={2}
            placeholder="Markets and investing, one video a day"
          />
        </Field>
        <Field orientation="horizontal">
          <FieldContent>
            <FieldLabel htmlFor="pack-shared">Share with other members</FieldLabel>
            <FieldDescription>
              They can find this pack and subscribe to it. They see its channels and your name, and cannot change it.
            </FieldDescription>
          </FieldContent>
          <Switch id="pack-shared" checked={isShared} onCheckedChange={setIsShared} />
        </Field>
      </FieldGroup>
      <DialogFooter>
        <Button type="button" variant="outline" onClick={() => onDone(false)}>
          Cancel
        </Button>
        <Button type="submit" disabled={saving}>
          {saving && <Spinner />}
          {saving ? "Saving…" : pack ? "Save pack" : "Create pack"}
        </Button>
      </DialogFooter>
    </form>
  );
}
