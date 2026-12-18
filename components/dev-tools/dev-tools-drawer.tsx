"use client";

import * as React from "react";
import { Wrench } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { Spinner } from "@/components/ui/spinner";
import { Switch } from "@/components/ui/switch";
import { Eyebrow, Text } from "@/components/ui/typography";

import {
  type DevToolHelper,
  useDevToolsCommands,
  useDevToolsState,
} from "./dev-tools-context";

const DEFAULT_SECTION = "Tools";

/**
 * Floating trigger + right-side drawer for dev/tester helpers. Only mounted
 * in `NODE_ENV === "development"`. Reads registered helpers from
 * `DevToolsProvider` and groups them by section.
 */
export function DevToolsDrawer() {
  const state = useDevToolsState();
  const commands = useDevToolsCommands();

  if (process.env.NODE_ENV !== "development") return null;
  if (!state || !commands) return null;

  const { helpers, open } = state;
  const { setOpen } = commands;
  const grouped = groupBySection(helpers);

  return (
    <>
      <Button
        type="button"
        variant="secondary"
        size="icon"
        aria-label="Open dev tools"
        onClick={() => setOpen(true)}
        // The corner belongs to the assistant where there is one: the wrench
        // then sits over it, centred on it, and drops back when it is gone. On a
        // phone it keeps to the left, above whatever bar takes the bottom edge.
        className="fixed right-4 bottom-safe-4 z-40 rounded-full border border-warning/40 bg-popover text-warning shadow-lg transition-[bottom,right] hover:bg-popover dark:bg-popover dark:hover:bg-popover in-[body:has([data-slot=assistant-button]:not(.hidden))]:right-6 in-[body:has([data-slot=assistant-button]:not(.hidden))]:bottom-safe-20 max-md:right-auto! max-md:bottom-safe-20! max-md:left-4 max-md:size-9"
      >
        <Wrench />
      </Button>
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent side="right" className="flex w-full flex-col gap-0 sm:max-w-sm">
          <SheetHeader className="border-b">
            <SheetTitle className="flex items-center gap-2">
              <Wrench aria-hidden className="size-4 text-warning" /> Dev tools
            </SheetTitle>
            <SheetDescription>
              Page-scoped helpers — only visible in development.
            </SheetDescription>
          </SheetHeader>
          <div className="flex-1 overflow-y-auto p-4">
            {grouped.length === 0 ? (
              <EmptyState icon={Wrench} title="No helpers registered for this page yet" />
            ) : (
              <div className="flex flex-col gap-6">
                {grouped.map(({ section, items }) => (
                  <section key={section} className="flex flex-col gap-2">
                    <Eyebrow as="div" size="sm" role="heading" aria-level={3}>
                      {section}
                    </Eyebrow>
                    <ul className="flex flex-col gap-2">
                      {items.map((helper) => (
                        <li key={helper.id ?? helper.kind}>
                          <HelperRow helper={helper} />
                        </li>
                      ))}
                    </ul>
                  </section>
                ))}
              </div>
            )}
          </div>
        </SheetContent>
      </Sheet>
    </>
  );
}

function HelperRow({ helper }: { helper: DevToolHelper }) {
  if (helper.kind === "toggle") {
    return (
      <div className="flex items-center justify-between gap-3 rounded-lg border bg-card p-3">
        <HelperText label={helper.label} description={helper.description} />
        <Switch
          checked={helper.checked}
          onCheckedChange={helper.onChange}
          aria-label={helper.label}
        />
      </div>
    );
  }

  if (helper.kind === "action") {
    return <ActionRow helper={helper} />;
  }

  return <div className="rounded-lg border bg-card p-3">{helper.render()}</div>;
}

function HelperText({ label, description }: { label: string; description?: string }) {
  return (
    <div className="min-w-0">
      <Text weight="medium">{label}</Text>
      {description && <Text variant="small">{description}</Text>}
    </div>
  );
}

function ActionRow({
  helper,
}: {
  helper: Extract<DevToolHelper, { kind: "action" }>;
}) {
  const [pending, startTransition] = React.useTransition();
  const Icon = helper.icon;
  const handleClick = (): void => {
    startTransition(async () => {
      try {
        await helper.onRun();
      } catch (error) {
        toast.error(
          error instanceof Error ? error.message : "Action failed"
        );
      }
    });
  };

  return (
    <div className="flex items-center justify-between gap-3 rounded-lg border bg-card p-3">
      <HelperText label={helper.label} description={helper.description} />
      <Button
        size="sm"
        variant={helper.variant === "destructive" ? "destructive" : "outline"}
        onClick={handleClick}
        disabled={pending}
        aria-label={`Run: ${helper.label}`}
      >
        {pending ? <Spinner /> : Icon && <Icon />}
        {pending ? "Running…" : "Run"}
      </Button>
    </div>
  );
}

function groupBySection(
  helpers: DevToolHelper[]
): { section: string; items: DevToolHelper[] }[] {
  const map = new Map<string, DevToolHelper[]>();
  for (const h of helpers) {
    const key = h.section ?? DEFAULT_SECTION;
    const arr = map.get(key);
    if (arr) arr.push(h);
    else map.set(key, [h]);
  }
  return Array.from(map.entries()).map(([section, items]) => ({ section, items }));
}
