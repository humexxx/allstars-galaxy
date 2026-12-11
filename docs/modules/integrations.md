# Integrations

> **Status:** Active
> **Last reviewed:** 2026-12-11

## Overview
Per-account integrations with outside services the owner uses on a routine,
so the portal can do the chore for them. Each account searches a catalog,
adds an integration and connects its own account there. The first one books
a haircut at Men's Barber Shop, San Joaquín de Flores: pick the service
and day, then a time and a barber who is free that day, confirm.

## Routes
- `/portal/integrations` — your integrations and the searchable catalog (gated by `requireModulePage("integrations")`)
- `/portal/integrations/[key]` — one integration: connect the account, book an appointment

## Server actions — `/app/actions/`
- `integrations.ts` — add / remove, connect / disconnect an account, `getBookingDayAction` (a day's open times and which barbers are free on it), `bookAppointmentAction`

## Services — `/lib/services/`
- `integrations-service.ts` — the account's rows, connecting (checks the login, then seals the password), the booking window, a day's slots for the shop and for each barber (`getBookingDay`: one question per barber, the shop has no other way to say who is free) and booking

## Schemas — `/schemas/`
- `integrations.ts` — `integrationKeySchema`, `connectIntegrationSchema`, `bookingHoursSchema`, `bookingDaySchema`, `bookAppointmentSchema`

## Types — `/types/`
- `integrations.ts` — `UserIntegration` (never the sealed credential), booking options, slots and the confirmation

## Components
`components/integrations/` — the catalog (one searchable grid of cards, filtered All / Yours), the account connection card and the barbershop booking card (client components). Time and barber are chosen together in `slot-time-field.tsx`: a popover with the barbers free that day as filter chips, the hours that have openings, then the start times inside the chosen hour (each naming who is free at it while no barber is chosen), so a day with seventy slots never lists them all at once.

## DB tables — `db/schema.ts`
- `user_integrations` — one row per account and integration; the provider email and the AES-256-GCM-sealed password

## Notes
- Conventional Commits scope: `integrations`
- Catalog in `lib/integrations/catalog.ts`; module key `integrations` in `lib/access/modules.ts` (area "Automation").
- The barbershop books through BEWE (`api.bewe.co`), the agenda behind its "Agenda ahora" button. It has no public API: `lib/integrations/bewe-client.ts` makes the calls its widget makes, so a change on their side breaks it. Barbers are sent by RESOURCE id. `BEWE_API_BASE_URL` points it at a stand-in for local testing.
- Passwords are sealed with `INTEGRATIONS_ENCRYPTION_KEY` (`lib/integrations/secret-box.ts`), opened only on the server at booking time, and never sent to the browser. Connect checks them against BEWE first.
- Connecting, booking and removing refuse while an admin impersonates: a credential and a booking are the owner's own.
- "Today" for a booking is the shop's (`America/Costa_Rica`), not the reader's; bookings open 60 days ahead.
