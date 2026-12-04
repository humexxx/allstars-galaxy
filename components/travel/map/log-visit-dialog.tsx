"use client";

import { useEffect, useState, useTransition } from "react";
import { zodResolver } from "@hookform/resolvers/zod";
import { Check, MapPin, MapPinOff } from "lucide-react";
import { Controller, useForm, useWatch } from "react-hook-form";
import { toast } from "sonner";

import { findVisitPlacesAction, logVisitAction } from "@/app/actions/travel";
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
import { logVisitSchema, type LogVisitData, type LogVisitInput } from "@/schemas/travel";
import type { VisitPlace } from "@/types/travel";

const EMPTY: LogVisitInput = { place: "", startedOn: null, endedOn: null, note: null };

/** "Japan", or "Florida, United States of America" when the text reached a region. */
export function visitPlaceLabel(place: VisitPlace): string {
  return place.regionName ? `${place.regionName}, ${place.countryName}` : place.countryName;
}

type Found = { text: string; places: VisitPlace[] };

/**
 * Where the map would put what is being typed, a beat after the typing stops.
 * The answer carries its text, so a slow one never speaks for a newer word.
 */
function useFoundPlaces(text: string): VisitPlace[] | null {
  const [found, setFound] = useState<Found | null>(null);
  const wanted = text.trim();
  useEffect(() => {
    if (wanted.length < 2) return;
    let live = true;
    const timer = window.setTimeout(() => {
      findVisitPlacesAction(wanted).then(
        (result) => live && setFound({ text: wanted, places: result.success ? result.data : [] }),
        () => undefined
      );
    }, 350);
    return () => {
      live = false;
      window.clearTimeout(timer);
    };
  }, [wanted]);
  return found && found.text === wanted && wanted.length >= 2 ? found.places : null;
}

/**
 * Logs a place the user has been, from before their trips were kept here. Only
 * the place is asked for; the map answers where it will mark it while it is
 * still being typed, so nobody saves a name it cannot find.
 */
export function LogVisitDialog({
  open,
  onOpenChange,
  onLogged,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onLogged: () => void;
}): React.ReactElement {
  const [saving, startSaving] = useTransition();
  const {
    register,
    handleSubmit,
    control,
    reset,
    formState: { errors },
  } = useForm<LogVisitInput, unknown, LogVisitData>({ resolver: zodResolver(logVisitSchema), defaultValues: EMPTY });

  const place = useWatch({ control, name: "place" }) ?? "";
  const startedOn = useWatch({ control, name: "startedOn" });
  const found = useFoundPlaces(open ? place : "");

  const close = (next: boolean): void => {
    if (!next) reset(EMPTY);
    onOpenChange(next);
  };

  const onSubmit = (values: LogVisitData): void => {
    startSaving(async () => {
      const result = await logVisitAction(values);
      if (!result.success) {
        toast.error(result.error);
        return;
      }
      toast.success(`${result.data.map(visitPlaceLabel).join(" · ")} is on your map`);
      reset(EMPTY);
      onLogged();
    });
  };

  return (
    <Dialog open={open} onOpenChange={close}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Log a place you&apos;ve been</DialogTitle>
          <DialogDescription>
            For the trips from before you kept them here. Only the place is needed, and it goes on your map.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit(onSubmit)} className="@container flex flex-col gap-4">
          <Field className="gap-2" data-invalid={!!errors.place}>
            <FieldLabel htmlFor="visit-place">Where</FieldLabel>
            <Input
              id="visit-place"
              placeholder="Tokyo, Japan"
              autoComplete="off"
              aria-invalid={!!errors.place}
              aria-describedby="visit-place-found"
              {...register("place")}
            />
            {/* One line always, so the form does not jump as the answer comes. */}
            <div id="visit-place-found" aria-live="polite" className="flex min-h-6 flex-wrap items-center gap-2 text-xs">
              {found === null ? (
                <span className="flex items-center gap-1.5 text-muted-foreground">
                  <MapPin aria-hidden className="size-3.5" />A country, a city or a region. Several? Separate them with “·”.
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
