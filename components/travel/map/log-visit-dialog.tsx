"use client";

import { useEffect, useState, useTransition } from "react";
import { zodResolver } from "@hookform/resolvers/zod";
import { Check, MapPin, MapPinOff } from "lucide-react";
import { Controller, useForm, useWatch } from "react-hook-form";
import { toast } from "sonner";

import { findVisitPlacesAction, logVisitAction } from "@/app/actions/travel";
import { runAction } from "@/lib/actions/run";
import { Button } from "@/components/ui/button";
import { DateField } from "@/components/ui/date-field";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Field, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import { Textarea } from "@/components/ui/textarea";
import { countryFlag } from "@/lib/travel/airports";
import type { PlaceSuggestion } from "@/lib/travel/place-suggest";
import { cn } from "@/lib/utils";
import { logVisitSchema, type LogVisitData, type LogVisitInput } from "@/schemas/travel";
import type { VisitPlace } from "@/types/travel";

const EMPTY: LogVisitInput = { place: "", startedOn: null, endedOn: null, note: null };

/** "Japan", or "Florida, United States of America" when the text reached a region. */
export function visitPlaceLabel(place: VisitPlace): string {
  return place.regionName ? `${place.regionName}, ${place.countryName}` : place.countryName;
}

type Answer = { found: VisitPlace[]; suggestions: PlaceSuggestion[] };

/**
 * What the half-typed place could be and where the map would put it, a beat
 * after the typing stops. The answer carries its text, so a slow one never
 * speaks for a newer word.
 */
function usePlaceAnswer(text: string, suggest: boolean): Answer | null {
  const [answer, setAnswer] = useState<(Answer & { text: string }) | null>(null);
  const wanted = text.trim();
  useEffect(() => {
    if (wanted.length < 2) return;
    let live = true;
    const timer = window.setTimeout(() => {
      findVisitPlacesAction(wanted, suggest).then(
        (result) => live && setAnswer({ text: wanted, ...(result.success ? result.data : { found: [], suggestions: [] }) }),
        () => undefined
      );
    }, 300);
    return () => {
      live = false;
      window.clearTimeout(timer);
    };
  }, [wanted, suggest]);
  return answer && answer.text === wanted && wanted.length >= 2 ? answer : null;
}

const KIND_LABEL = { country: "Country", region: "Region", city: "City", place: "Place" } as const;

/**
 * Logs a place the user has been, from before their trips were kept here. Only
 * the place is asked for: the box offers the places a half-typed name could
 * be, from the names the map itself knows, and says where it will mark the
 * one chosen — so nobody saves a name it cannot find.
 */
export function LogVisitDialog({
  open,
  onOpenChange,
  onLogged,
  onCloseAutoFocus,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onLogged: () => void;
  onCloseAutoFocus?: (event: Event) => void;
}): React.ReactElement {
  const [saving, startSaving] = useTransition();
  const {
    register,
    handleSubmit,
    control,
    reset,
    setValue,
    formState: { errors },
  } = useForm<LogVisitInput, unknown, LogVisitData>({ resolver: zodResolver(logVisitSchema), defaultValues: EMPTY });

  const place = useWatch({ control, name: "place" }) ?? "";
  const startedOn = useWatch({ control, name: "startedOn" });
  const [settled, setSettled] = useState<string | null>(null);
  // A name just picked from the list needs its place confirmed, not the list again.
  const answer = usePlaceAnswer(open ? place : "", place !== settled);
  const found = answer?.found ?? null;
  // The line a suggestion wrote into the box: it is an answer, not a question,
  // so the list steps aside until the text is changed again.
  const [active, setActive] = useState(-1);
  const options = place === settled ? [] : (answer?.suggestions ?? []);
  const listed = options.length > 0;

  const pick = (suggestion: PlaceSuggestion): void => {
    setValue("place", suggestion.text, { shouldValidate: true, shouldDirty: true });
    setSettled(suggestion.text);
    setActive(-1);
  };

  const onPlaceKey = (event: React.KeyboardEvent<HTMLInputElement>): void => {
    if (!listed) return;
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      const step = event.key === "ArrowDown" ? 1 : -1;
      setActive((at) => (at + step + options.length + (at === -1 && step === -1 ? 1 : 0)) % options.length);
    } else if (event.key === "Enter" && options[active]) {
      event.preventDefault();
      pick(options[active]);
    }
  };

  const close = (next: boolean): void => {
    if (!next) {
      reset(EMPTY);
      setSettled(null);
      setActive(-1);
    }
    onOpenChange(next);
  };

  const onSubmit = (values: LogVisitData): void => {
    startSaving(async () => {
      const result = await runAction(logVisitAction(values), { failure: "Could not log the visit" });
      if (!result.ok) return;
      if (result.data) toast.success(`${result.data.map(visitPlaceLabel).join(" · ")} is on your map`);
      reset(EMPTY);
      onLogged();
    });
  };

  return (
    <Dialog open={open} onOpenChange={close}>
      <DialogContent
        className="sm:max-w-md"
        onCloseAutoFocus={onCloseAutoFocus}
        // Escape closes the list first. Here, not on the input: the dialog
        // listens on the document, before any handler of the input runs.
        onEscapeKeyDown={(event) => {
          if (!listed) return;
          event.preventDefault();
          setSettled(place);
        }}
      >
        <DialogHeader>
          <DialogTitle>Log a place you&apos;ve been</DialogTitle>
          <DialogDescription>
            For the trips from before you kept them here. Only the place is needed, and it goes on your map.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit(onSubmit)} className="@container flex flex-col gap-4">
          <Field className="gap-2" data-invalid={!!errors.place}>
            <FieldLabel htmlFor="visit-place">Where</FieldLabel>
            <div className="relative">
              <Input
                id="visit-place"
                placeholder="Tokyo, Japan"
                autoComplete="off"
                role="combobox"
                aria-expanded={listed}
                aria-controls="visit-place-options"
                aria-autocomplete="list"
                aria-activedescendant={listed && active >= 0 ? `visit-place-option-${active}` : undefined}
                aria-invalid={!!errors.place}
                aria-describedby="visit-place-found"
                onKeyDown={onPlaceKey}
                {...register("place", { onChange: () => setActive(-1) })}
              />
              {/* Over the fields below, inside the dialog: the form keeps its
                  height while the list comes and goes. */}
              {listed && (
                <ul
                  id="visit-place-options"
                  role="listbox"
                  aria-label="Places"
                  className="assistant-rise absolute inset-x-0 top-full z-20 mt-1 flex max-h-64 flex-col overflow-y-auto rounded-lg border bg-popover p-1 shadow-lg"
                >
                  {options.map((option, n) => (
                    <li
                      key={option.text}
                      id={`visit-place-option-${n}`}
                      role="option"
                      aria-selected={n === active}
                      className={cn(
                        "flex cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-sm",
                        n === active ? "bg-accent text-accent-foreground" : "hover:bg-muted"
                      )}
                      // Before the input's blur, so the press is not lost to it.
                      onPointerDown={(event) => event.preventDefault()}
                      onClick={() => pick(option)}
                      onPointerMove={() => setActive(n)}
                    >
                      <span aria-hidden>{countryFlag(option.country)}</span>
                      <span className="flex min-w-0 flex-1 items-baseline gap-2">
                        <span className="max-w-full shrink-0 truncate font-medium">{option.label}</span>
                        {option.detail && <span className="truncate text-xs text-muted-foreground">{option.detail}</span>}
                      </span>
                      <span className="shrink-0 text-2xs text-muted-foreground">{KIND_LABEL[option.kind]}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
            {/* One line always, so the form does not jump as the answer comes. */}
            <div
              id="visit-place-found"
              aria-live="polite"
              className="flex min-h-6 flex-wrap items-center gap-2 text-xs"
            >
              {found === null ? (
                <span className="flex items-center gap-1.5 text-muted-foreground">
                  <MapPin aria-hidden className="size-3.5" />
                  Start typing a country, a city or a region.
                </span>
              ) : found.length === 0 ? (
                <span className="flex items-center gap-1.5 text-muted-foreground">
                  <MapPinOff aria-hidden className="size-3.5" />
                  Not on the map yet. Try adding the country.
                </span>
              ) : (
                found.map((p) => (
                  <span
                    key={`${p.country}-${p.regionName ?? ""}`}
                    className="assistant-pop flex items-center gap-1.5 rounded-full bg-success/10 px-2 py-0.5 font-medium text-success"
                  >
                    <span aria-hidden>{countryFlag(p.country)}</span>
                    {visitPlaceLabel(p)}
                    <Check aria-hidden className="size-3" />
                  </span>
                ))
              )}
            </div>
            <FieldError errors={[errors.place]} />
          </Field>

          <div className="grid gap-3 @sm:grid-cols-2">
            <Field className="gap-2" data-invalid={!!errors.startedOn}>
              <FieldLabel htmlFor="visit-from">
                From <span className="font-normal text-muted-foreground">optional</span>
              </FieldLabel>
              <Controller
                control={control}
                name="startedOn"
                render={({ field }) => (
                  <DateField
                    id="visit-from"
                    value={field.value ?? ""}
                    onChange={(day) => field.onChange(day || null)}
                    placeholder="Whenever"
                    clearable
                    aria-invalid={!!errors.startedOn}
                  />
                )}
              />
              <FieldError errors={[errors.startedOn]} />
            </Field>
            <Field className="gap-2" data-invalid={!!errors.endedOn}>
              <FieldLabel htmlFor="visit-to">
                To <span className="font-normal text-muted-foreground">optional</span>
              </FieldLabel>
              <Controller
                control={control}
                name="endedOn"
                render={({ field }) => (
                  <DateField
                    id="visit-to"
                    value={field.value ?? ""}
                    onChange={(day) => field.onChange(day || null)}
                    min={startedOn || undefined}
                    placeholder="Same day"
                    clearable
                    aria-invalid={!!errors.endedOn}
                  />
                )}
              />
              <FieldError errors={[errors.endedOn]} />
            </Field>
          </div>

          <Field className="gap-2" data-invalid={!!errors.note}>
            <FieldLabel htmlFor="visit-note">
              Note <span className="font-normal text-muted-foreground">optional</span>
            </FieldLabel>
            <Textarea
              id="visit-note"
              rows={2}
              placeholder="Cherry blossom season with the family"
              aria-invalid={!!errors.note}
              {...register("note")}
            />
            <FieldError errors={[errors.note]} />
          </Field>

          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => close(false)} disabled={saving}>
              Cancel
            </Button>
            <Button type="submit" disabled={saving}>
              {saving ? <Spinner /> : <MapPin />}
              Add to my map
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
