"use client";

import { useState } from "react";
import { Clock } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { ScrollArea } from "@/components/ui/scroll-area";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { Eyebrow } from "@/components/ui/typography";
import { formatSlotHour, prettyBarberName } from "@/lib/integrations/format";
import { cn } from "@/lib/utils";
import type { BookingDay, BookingSlot } from "@/types/integrations";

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

const ANY = "any";

/** Who is free at a start time: up to two names, then a count. */
export function freeAt(barbers: BookingDay["barbers"], hour: string): string {
  const names = barbers.filter((b) => b.slots.some((s) => s.hour === hour)).map((b) => prettyBarberName(b.name));
  return names.length > 2 ? `${names.length} barbers` : names.join(", ");
}

/**
 * A free start time and who cuts, in one place: the barbers free that day
 * filter the times, and with no barber chosen each time says who is free at it.
 * The time is two short steps (the hour, then the minute), never every slot at once.
 */
export function SlotTimeField({
  id,
  slots,
  barbers,
  barberId,
  onBarberChange,
  value,
  onChange,
}: {
  id?: string;
  /** The chosen barber's open times, or the shop's. Null while the day is loading. */
  slots: BookingSlot[] | null;
  /** The barbers with an opening that day. */
  barbers: BookingDay["barbers"];
  barberId: string | null;
  onBarberChange: (id: string | null) => void;
  value: string | null;
  onChange: (hour: string) => void;
}): React.ReactElement {
  const [open, setOpen] = useState(false);
  const [browsed, setBrowsed] = useState<number | null>(null);

  const groups = groupSlotsByHour(slots ?? []);
  const valueHour = value ? Number(value.split(":")[0]) : null;
  const barber = barbers.find((b) => b.id === barberId) ?? null;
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
            {slots === null
              ? "Loading times…"
              : value
                ? `${formatSlotHour(value)} · ${barber ? prettyBarberName(barber.name) : "any barber"}`
                : barber
                  ? `Pick a time with ${prettyBarberName(barber.name)}`
                  : "Pick a time"}
          </span>
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-88 max-w-(--radix-popover-content-available-width) gap-0 p-0" align="start">
        {barbers.length > 0 && (
          <div className="flex flex-col gap-2 border-b p-3">
            <Eyebrow>Barber</Eyebrow>
            <ToggleGroup
              type="single"
              variant="outline"
              size="sm"
              aria-label="Barber"
              value={barber?.id ?? ANY}
              onValueChange={(v) => {
                if (!v) return;
                onBarberChange(v === ANY ? null : v);
                setBrowsed(null);
              }}
            >
              <ToggleGroupItem value={ANY}>Any</ToggleGroupItem>
              {barbers.map((b) => (
                <ToggleGroupItem key={b.id} value={b.id}>
                  {prettyBarberName(b.name)}
                </ToggleGroupItem>
              ))}
            </ToggleGroup>
          </div>
        )}
        <div className="grid grid-cols-5 divide-x">
          <div className="col-span-2 flex min-w-0 flex-col">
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
          <div className="col-span-3 flex min-w-0 flex-col">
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
                  className="justify-between gap-2 font-mono tabular-nums"
                  onClick={() => {
                    onChange(s.hour);
                    setOpen(false);
                    setBrowsed(null);
                  }}
                >
                  {formatSlotHour(s.hour)}
                  {!barber && (
                    <span
                      className={cn(
                        "min-w-0 truncate font-sans text-2xs",
                        s.hour === value ? "text-primary-foreground/80" : "text-muted-foreground"
                      )}
                    >
                      {freeAt(barbers, s.hour)}
                    </span>
                  )}
                </Button>
              ))}
            </div>
          </div>
        </div>
      </PopoverContent>
    </Popover>
  );
}
