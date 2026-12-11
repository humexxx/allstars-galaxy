"use client";

import { useEffect, useState, useTransition } from "react";
import { CalendarCheck, Clock } from "lucide-react";

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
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
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { DateField } from "@/components/ui/date-field";
import { Field, FieldError, FieldGroup, FieldLabel, FieldLegend, FieldSet } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { Mono } from "@/components/ui/typography";
import {
  bookAppointmentAction,
  getBookingEmployeesAction,
  getBookingSlotsAction,
} from "@/app/actions/integrations";
import { runAction } from "@/lib/actions/run";
import { formatColones, formatSlotHour, prettyServiceName } from "@/lib/integrations/format";
import type { IntegrationKey } from "@/lib/integrations/catalog";
import { formatWeekdayDayYear } from "@/lib/utils/date";
import type {
  BookingConfirmation,
  BookingEmployeeOption,
  BookingServiceOption,
  BookingSlot,
} from "@/types/integrations";

const ANY = "any";

type Props = {
  integrationKey: IntegrationKey;
  services: BookingServiceOption[];
  /** The shop's today and the last bookable day, YYYY-MM-DD. */
  bookingWindow: { first: string; last: string };
  connected: boolean;
};

/** Service → barber → day → a free time → confirm. Times are the shop's own clock. */
export function BarbershopBooking({ integrationKey, services, bookingWindow, connected }: Props): React.ReactElement {
  const defaultService = services.find((s) => /^corte y barba$/i.test(s.name.trim())) ?? services[0];
  const [serviceId, setServiceId] = useState(defaultService?.id ?? "");
  const [employeeId, setEmployeeId] = useState<string>(ANY);
  const [employeesFor, setEmployeesFor] = useState<{ serviceId: string; list: BookingEmployeeOption[] } | null>(null);
  const [day, setDay] = useState(bookingWindow.first);
  // Each answer carries the question it answers, so a stale one is never shown.
  const [slotsFor, setSlotsFor] = useState<{ query: string; slots: BookingSlot[]; error: string | null } | null>(null);
  const [picked, setPicked] = useState<{ query: string; hour: string } | null>(null);
  const [comment, setComment] = useState("");
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [booked, setBooked] = useState<BookingConfirmation | null>(null);
  const [booking, startBooking] = useTransition();

  const service = services.find((s) => s.id === serviceId) ?? null;
  const employees = employeesFor?.serviceId === serviceId ? employeesFor.list : [];
  const employee = employees.find((e) => e.id === employeeId) ?? null;
  const query = `${serviceId}|${employeeId}|${day}`;
  const slots = slotsFor?.query === query ? slotsFor.slots : null;
  const slotsError = slotsFor?.query === query ? slotsFor.error : null;
  const hour = picked?.query === query ? picked.hour : null;
  const dayProblem =
    slotsError ??
    (slots?.length === 0
      ? employeeId === ANY
        ? "No open times on this day. Pick another day."
        : "No open times with this barber on this day. Pick another day or any barber."
      : null);

  useEffect(() => {
    if (!serviceId) return;
    let live = true;
    void getBookingEmployeesAction(integrationKey, serviceId).then((r) => {
      if (live && r.success) setEmployeesFor({ serviceId, list: r.data });
    });
    return () => {
      live = false;
    };
  }, [integrationKey, serviceId]);

  useEffect(() => {
    if (!serviceId || !day) return;
    let live = true;
    const asked = `${serviceId}|${employeeId}|${day}`;
    getBookingSlotsAction({
      key: integrationKey,
      serviceId,
      employeeId: employeeId === ANY ? null : employeeId,
      day,
    })
      .then((r) => {
        if (live) setSlotsFor(r.success ? { query: asked, slots: r.data, error: null } : { query: asked, slots: [], error: r.error });
      })
      .catch(() => {
        if (live) setSlotsFor({ query: asked, slots: [], error: "Could not reach the barbershop" });
      });
    return () => {
      live = false;
    };
  }, [integrationKey, serviceId, employeeId, day]);

  const setHour = (value: string | null): void => setPicked(value ? { query, hour: value } : null);
  const changeService = (id: string): void => {
    setServiceId(id);
    setEmployeeId(ANY);
  };

  const price = slots?.find((s) => s.hour === hour)?.price || service?.price || 0;

  const confirm = (): void => {
    if (!hour || !service) return;
    startBooking(async () => {
      const result = await runAction(
        bookAppointmentAction({
          key: integrationKey,
          serviceId: service.id,
          employeeId: employeeId === ANY ? null : employeeId,
          day,
          hour,
          comment: comment.trim() || undefined,
        }),
        { success: "Appointment booked", failure: "Failed to book the appointment" }
      );
      setConfirmOpen(false);
      if (result.ok && result.data) {
        setBooked(result.data);
        setSlotsFor((current) =>
          current ? { ...current, slots: current.slots.filter((slot) => slot.hour !== hour) } : current
        );
        setHour(null);
      }
    });
  };

  if (services.length === 0) {
    return (
      <Alert>
        <AlertTitle>No services to book online</AlertTitle>
        <AlertDescription>The barbershop is not offering online bookings right now.</AlertDescription>
      </Alert>
    );
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Book an appointment</CardTitle>
        <CardDescription>Times are the shop&apos;s, in Costa Rica.</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-6">
        {booked && (
          <Alert>
            <CalendarCheck />
            <AlertTitle>Booked: {prettyServiceName(booked.serviceName)}</AlertTitle>
            <AlertDescription>
              {formatWeekdayDayYear(booked.day)} at {formatSlotHour(booked.hour)}
              {booked.employeeName ? ` with ${booked.employeeName}` : ""} · {formatColones(booked.price)}. The shop
              emails you the confirmation.
            </AlertDescription>
          </Alert>
        )}

        <FieldGroup className="grid grid-cols-1 gap-4 md:grid-cols-3">
          <Field className="md:col-span-3">
            <FieldLabel htmlFor="booking-service">Service</FieldLabel>
            <Select value={serviceId} onValueChange={changeService}>
              <SelectTrigger id="booking-service" className="w-full">
                <SelectValue placeholder="Pick a service" />
              </SelectTrigger>
              <SelectContent>
                {services.map((s) => (
                  <SelectItem key={s.id} value={s.id}>
                    {prettyServiceName(s.name)} · {s.minutes} min · {formatColones(s.price)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
          <Field>
            <FieldLabel htmlFor="booking-employee">Barber</FieldLabel>
            <Select value={employeeId} onValueChange={setEmployeeId}>
              <SelectTrigger id="booking-employee" className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={ANY}>Any barber</SelectItem>
                {employees.map((e) => (
                  <SelectItem key={e.id} value={e.id}>
                    {e.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
          <Field className="md:col-span-2" data-invalid={dayProblem ? true : undefined}>
            <FieldLabel htmlFor="booking-day">Day</FieldLabel>
            <DateField
              id="booking-day"
              value={day}
              onChange={setDay}
              min={bookingWindow.first}
              aria-invalid={dayProblem ? true : undefined}
              aria-describedby={dayProblem ? "booking-day-error" : undefined}
            />
            {dayProblem && <FieldError id="booking-day-error">{dayProblem}</FieldError>}
          </Field>
        </FieldGroup>

        {!dayProblem && (
          <FieldSet>
            <FieldLegend variant="label">Open times</FieldLegend>
            {slots === null ? (
              <div className="grid grid-cols-3 gap-2 sm:grid-cols-5 lg:grid-cols-6" aria-busy="true">
                {Array.from({ length: 12 }).map((_, i) => (
                  <Skeleton key={i} className="h-9 w-full" />
                ))}
              </div>
            ) : (
              <div role="radiogroup" aria-label="Open times" className="grid grid-cols-3 gap-2 sm:grid-cols-5 lg:grid-cols-6">
                {slots.map((s) => (
                  <Button
                    key={s.hour}
                    type="button"
                    role="radio"
                    aria-checked={hour === s.hour}
                    variant={hour === s.hour ? "default" : "outline"}
                    size="sm"
                    className="font-mono tabular-nums"
                    onClick={() => setHour(s.hour)}
                  >
                    {formatSlotHour(s.hour)}
                  </Button>
                ))}
              </div>
            )}
          </FieldSet>
        )}

        <Field>
          <FieldLabel htmlFor="booking-comment">Note for the shop (optional)</FieldLabel>
          <Input
            id="booking-comment"
            value={comment}
            maxLength={300}
            onChange={(e) => setComment(e.target.value)}
            placeholder="e.g. fade on the sides"
          />
        </Field>
      </CardContent>
      <CardFooter className="flex-wrap justify-end gap-3">
        {connected && hour && service && (
          <Mono className="mr-auto text-sm text-muted-foreground">{formatColones(price)}</Mono>
        )}
        {connected ? (
          <Button disabled={!hour || !service || booking} onClick={() => setConfirmOpen(true)}>
            <Clock data-icon="inline-start" />
            {hour ? `Book ${formatSlotHour(hour)}` : "Pick a time"}
          </Button>
        ) : (
          // A disabled button gets no pointer or focus events, so the
          // explanation hangs off a focusable wrapper.
          <Tooltip>
            <TooltipTrigger asChild>
              <span tabIndex={0} className="inline-flex rounded-md">
                <Button disabled>
                  <Clock data-icon="inline-start" />
                  Pick a time
                </Button>
              </span>
            </TooltipTrigger>
            <TooltipContent>Connect your barbershop account first</TooltipContent>
          </Tooltip>
        )}
      </CardFooter>

      <AlertDialog open={confirmOpen} onOpenChange={(open) => !booking && setConfirmOpen(open)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Book this appointment?</AlertDialogTitle>
            <AlertDialogDescription>
              {service ? prettyServiceName(service.name) : ""} on {formatWeekdayDayYear(day)} at{" "}
              {hour ? formatSlotHour(hour) : ""}
              {employee ? ` with ${employee.name}` : " with any barber"}, {formatColones(price)} paid at the shop. It is
              booked on your account at the barbershop.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={booking}>Not yet</AlertDialogCancel>
            <AlertDialogAction
              disabled={booking}
              onClick={(e) => {
                e.preventDefault();
                confirm();
              }}
            >
              {booking ? "Booking…" : "Book it"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Card>
  );
}
