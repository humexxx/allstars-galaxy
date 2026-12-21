# Integrations

> **Status:** Active
> **Last reviewed:** 2026-12-20

## Overview
Per-account integrations with outside services the owner uses on a routine,
so the portal can do the chore for them. Each account searches a catalog,
adds an integration and connects its own account there. The first one books
a haircut at Men's Barber Shop, San Joaquín de Flores: pick the service
and day, then a time and a barber who is free that day, confirm. The second orders the owner's
usual Papa John's (Costa Rica): set the pizzas, address and payment at the
door once, then "Order now" prices it live and places it after a confirmation
that shows the total.

## Routes
- `/portal/integrations` — your integrations and the searchable catalog (gated by `requireModulePage("integrations")`)
- `/portal/integrations/[key]` — one integration: connect the account, then book an appointment or set up and place the usual food order. A group key (`barbershop`) is the group's page: pick the shop (`?shop=`; else the one the account uses, else the first), then Book / History beside the account and the shop's location. A shop's own key redirects there.

## Server actions — `/app/actions/`
- `integrations.ts` — add / remove, connect / disconnect an account (`requestIntegrationCodeAction` then `confirmIntegrationCodeAction` for a provider that emails a code), `getBookingDayAction` (a day's open times and which barbers are free on it), `bookAppointmentAction`, `forgetAppointmentAction` (stops showing a remembered booking and takes its task off the board; cancels nothing at the shop); `getFoodOrderSetupAction`, `saveFoodOrderSettingsAction`, `quoteFoodOrderAction`, `placeFoodOrderAction` (all owner-only; quote and place take an optional one-off `order` that is never saved)

## Services — `/lib/services/`
- `integrations-service.ts` — the account's rows, connecting (checks the login, then seals the password; `requestIntegrationCode` / `confirmIntegrationCode` for an emailed code, which seal the sign-in it earns), the booking window, a day's slots for the shop and for each barber (`getBookingDay`: one question per barber, the shop has no other way to say who is free) and booking; `getPastAppointments` (the shop's own record of what is over, read with the owner's sign-in, never stored); `openCredentials` (the row with its password opened)
- `appointment-board-service.ts` — writes a booked appointment as a task on its day's board (first column that is not Done), only for an account that has the board, and removes it
- `food-order-service.ts` — the Papa John's order: setup (addresses, delivering store, menu), saving the usual order, quoting and placing it

## Schemas — `/schemas/`
- `integrations.ts` — `integrationKeySchema`, `connectIntegrationSchema`, `requestIntegrationCodeSchema`, `confirmIntegrationCodeSchema`, `bookingHoursSchema`, `bookingDaySchema`, `bookAppointmentSchema`, `upcomingAppointmentSchema`, `forgetAppointmentSchema`, `foodOrderSettingsSchema`, `placeFoodOrderSchema`

## Types — `/types/`
- `integrations.ts` — `UserIntegration` (never the sealed credential), booking options, slots and the confirmation; `PastAppointment`; `FoodOrderSettings`, `FoodOrderSetup`, `FoodOrderQuote`, `FoodOrderConfirmation`

## Components
`components/integrations/` — the catalog (one searchable grid of cards, filtered All / Yours), the account connection card, the barbershop booking card and its history, in two tabs (`barbershop-tabs.tsx`: Book, History; no tabs before the account is connected or while an admin looks), the history (`past-appointments.tsx`: visits, last visit and how often, then the visits by month) and the food order card (client components). The catalog opens on All, so an integration added to the catalog later is seen by an account that already has one. Time and barber are chosen together in `slot-time-field.tsx`: a popover with the barbers free that day as filter chips, the hours that have openings, then the start times inside the chosen hour (each naming who is free at it while no barber is chosen), so a day with seventy slots never lists them all at once. The integration page streams the provider's card behind a Suspense fallback shaped like it (`integration-skeletons.tsx`); `loading.tsx` cannot know the provider and shows the booking shape.

## DB tables — `db/schema.ts`
- `user_integrations` — one row per account and integration; the provider email and the AES-256-GCM-sealed password, `settings` (jsonb, per provider: the usual food order)

## Notes
- Conventional Commits scope: `integrations`
- Catalog in `lib/integrations/catalog.ts`; shops of one kind share a group (`INTEGRATION_GROUPS`, `catalogEntries`, `integrationsInGroup`): one catalog card, one page with a shop picker, while each shop keeps its own key, row and sign-in, so a second barbershop is one more catalog entry. A shop's `place` (landmark address, Plus Code, phone) feeds its location card (`shop-location.tsx`): a Google Maps embed on the Plus Code, since BEWE publishes `[0, 0]` for the shop's coordinates; module key `integrations` in `lib/access/modules.ts` (area "Automation").
- The barbershop books through BEWE (`api.bewe.co`), the agenda behind its "Agenda ahora" button. It has no public API: `lib/integrations/bewe-client.ts` makes the calls its widget makes, so a change on their side breaks it. Barbers are sent by RESOURCE id. `BEWE_API_BASE_URL` points it at a stand-in for local testing.
- Passwords are sealed with `INTEGRATIONS_ENCRYPTION_KEY` (`lib/integrations/secret-box.ts`), opened only on the server at booking time, and never sent to the browser. Connect checks them against BEWE first.
- Connecting, booking and removing refuse while an admin impersonates: a credential and a booking are the owner's own.
- "Today" for a booking is the shop's (`America/Costa_Rica`), not the reader's; bookings open 60 days ahead.
- Papa John's Costa Rica has no public API either: `lib/integrations/papajohns-client.ts` makes the calls papajohns.cr makes (read from its bundle, December 2026). The site has no passwords: an account signs in with a code emailed to it. `POST /v1/users/sign_in` names the account behind the email, Cognito's `CUSTOM_AUTH` with the site's app client emails the code, and `RespondToAuthChallenge` trades the code for tokens. A wrong code with tries left comes back as the challenge again with a new session, so the card lets it be typed again (the server re-seals the challenge with that session and the same clock); only Cognito refusing outright spends the request. What is stored sealed is the refresh token (`StoredSignIn`), renewed into a session with `REFRESH_TOKEN_AUTH` on each use (a rotated token in the answer replaces the stored one, written only over the sign-in it read so a disconnect or reconnect meanwhile wins; the email is kept lower-cased, as the site sends it in `X-USER-EMAIL`); once Papa John's refuses it the owner connects again with a new code. Between the two steps the Cognito session travels through the browser sealed, bound to the account that asked and good for fifteen minutes; `openSecret` refuses a tag shorter than 16 bytes, since that value comes back from the browser. A row sealed before this (a password) reads as "connect again". The store is the one that delivers to the saved address; its menu and the cart are priced by `api.papajohns.cr`.
- A booking made from here is remembered in the row's `settings.appointments` (no table of its own) until its day has passed at the shop, and written as a task on that day's board. `UserIntegration.upcoming` carries the ones still ahead: the integration page shows each above the booking form (`upcoming-appointments.tsx`) and the catalog card says when the next one is. The shop's record is the truth: one cancelled there keeps showing until its day passes or the owner removes it here. Nothing after the shop accepted the booking may read as a failure, so the board and the row are written best-effort.
- An order cannot leave twice. The row is stamped before the post, and only while no order left in the last two minutes (`ORDER_COOLDOWN_MS`). After the post, only a plain refusal from Papa John's means the order does not exist and puts the stamp back; a lost answer, a job that never settles or a busy server is `OrderUnconfirmed`, a refusal that tells the owner to check papajohns.cr before ordering again. A cart priced without a total is an error, never ₡0.
- Placing an order is fail-closed behind `PAPAJOHNS_ORDERS_ENABLED=true`; without it the card prices and confirms but sends nothing. Placing re-prices and refuses if the total moved from the one the owner confirmed. Payment is only ever at the door (cash, or a card machine where the store has one); nothing pays online. `PAPAJOHNS_API_BASE_URL` / `PAPAJOHNS_COGNITO_URL` point it at a stand-in.
- Past appointments are the shop's record, not ours: `GET /users/bookings` with the owner's token, the call behind the widget's "Mis reservas", so it lists what was booked from here, on the shop's site, by phone or at the counter. Nothing is stored. "Over" is a day that has passed at the shop, the line the upcoming ones are drawn by, so today's is never in both lists; a cancelled one says who cancelled (`res_client_rejected`, `res_late_cancel`, `res_rejected`). A booking names its barber only by EMPLOYEE id (`idEmployee`; absent, and tagged `no-employee`, when it was for any barber), so the name comes from the shop's public list of who performs each booked service (`getEmployees`, whose `id` is that employee id and `idResource` the one the hours call takes). A barber who has left stays unnamed; a visit for any barber says so. The card streams on its own and is not asked for while an admin impersonates (it signs in as the owner) or before the account is connected; a failure reads as "could not be read", never as an empty history.
- Cancelling is possible and not built: BEWE's widget cancels with `POST /users/bookings/:id/cancel` (Bearer token), and the shop allows it (`clientCanCancelAppointment`) up to `minimumCancelTime` (30) minutes before; a treatment's `timeLateCancel` marks a late one, which can cost a subscription or pack session. Read from the widget's code and the shop's public settings, December 2026; never called.
