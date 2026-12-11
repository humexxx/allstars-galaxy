"use client";

import { useState } from "react";
import { Clock } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Eyebrow } from "@/components/ui/typography";
import { formatSlotHour } from "@/lib/integrations/format";
import { cn } from "@/lib/utils";
import type { BookingSlot } from "@/types/integrations";

type HourGroup = { hour: number; slots: BookingSlot[] };

export function groupSlotsByHour(slots: BookingSlot[]): HourGroup[] {
  const groups: HourGroup[] = [];
  for (const slot of slots) {
    const hour = Number(slot.hour.split(":")[0]);
    const last = groups.at(-1);
    if (last && last.hour === hour) last.slots.push(slot);
    else groups.push({ hour, slots: [slot] });
  }
  return groups;
}

function hourLabel(hour: number): string {
  return `${hour % 12 === 0 ? 12 : hour % 12} ${hour >= 12 ? "PM" : "AM"}`;
}

/** A free start time, chosen in two short steps (the hour, then the minute) instead of from every slot at once. */
export function SlotTimeField({
  id,
  slots,
  value,
  onChange,
}: {
  id?: string;
  /** Null while the day's times are loading. */
  slots: BookingSlot[] | null;
  value: string | null;
  onChange: (hour: string) => void;
}): React.ReactElement {
  const [open, setOpen] = useState(false);
  const [browsed, setBrowsed] = useState<number | null>(null);

  const groups = groupSlotsByHour(slots ?? []);
  const valueHour = value ? Number(value.split(":")[0]) : null;
  const active =
    groups.find((g) => g.hour === browsed) ?? groups.find((g) => g.hour === valueHour) ?? groups[0] ?? null;

  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (!next) setBrowsed(null);
      }}
    >
      <PopoverTrigger asChild>
        <Button
          id={id}
          type="button"
          variant="outline"
          disabled={groups.length === 0}
          aria-busy={slots === null ? true : undefined}
          className={cn(
            "w-full min-w-0 justify-start rounded-md border-input/80 text-left font-normal shadow-none",
            !value && "text-muted-foreground"
          )}
        >
          <Clock className="shrink-0" />
          <span className="truncate">
            {slots === null ? "Loading times…" : value ? formatSlotHour(value) : "Pick a time"}
          </span>
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-72 p-0" align="start">
        <div className="grid grid-cols-2 divide-x">
          <div className="flex min-w-0 flex-col">
            <Eyebrow className="px-3 pt-3 pb-1">Hour</Eyebrow>
            <ScrollArea className="h-56">
              <div role="listbox" aria-label="Hour" className="flex flex-col gap-0.5 p-2">
                {groups.map((g) => (
                  <Button
                    key={g.hour}
                    type="button"
                    role="option"
                    aria-selected={g.hour === active?.hour}
                    variant={g.hour === active?.hour ? "secondary" : "ghost"}
                    size="sm"
                    className="justify-between font-mono tabular-nums"
                    onClick={() => setBrowsed(g.hour)}
                  >
                    {hourLabel(g.hour)}
                    <span className="text-2xs text-muted-foreground">{g.slots.length}</span>
                  </Button>
                ))}
              </div>
            </ScrollArea>
          </div>
          <div className="flex min-w-0 flex-col">
            <Eyebrow className="px-3 pt-3 pb-1">Start</Eyebrow>
            <div role="radiogroup" aria-label="Start time" className="flex flex-col gap-0.5 p-2">
              {active?.slots.map((s) => (
                <Button
                  key={s.hour}
                  type="button"
                  role="radio"
                  aria-checked={s.hour === value}
                  variant={s.hour === value ? "default" : "ghost"}
                  size="sm"
                  className="justify-start font-mono tabular-nums"
                  onClick={() => {
                    onChange(s.hour);
                    setOpen(false);
                    setBrowsed(null);
                  }}
                >
                  {formatSlotHour(s.hour)}
                </Button>
              ))}
            </div>
          </div>
        </div>
      </PopoverContent>
    </Popover>
  );
}
