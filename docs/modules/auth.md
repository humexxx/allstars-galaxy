# Auth

> **Status:** Active
> **Last reviewed:** 2026-12-28

## Overview
Supabase-backed authentication: email/password login, signup, password reset,
and SSR-friendly session management. Every server action opens with one of the
gates in `lib/services/auth-server.ts` / `lib/services/impersonation.ts`.

## Routes
- `/login`
- `/signup`
- `/forgot-password`
- `/update-password` — where the reset email lands (through `/auth/callback`,
  which signs the user in) to choose the new password. Without a session it
  sends the user back to `/forgot-password`. The reset link used to point at
  `/portal/profile/update-password`, a route that never existed, so a reset
  could not be completed.
- `/auth/callback` — OAuth / email confirmation callback. Surfaces failures
  instead of bouncing silently: provider `error`/`error_description` params, a
  missing `code`, and `exchangeCodeForSession` errors all redirect to
  `/login?error=<message>`, which the login form renders in its alert box.
  (Previously a failed exchange still redirected to `/portal`, whose layout
  bounced back to `/login` with no explanation.)

## Server actions — `/app/actions/`
- `auth.ts` — `signOutAction` (clears the impersonation cookie, server-side sign-out, redirect to `/login`). Login / signup / password reset still use the Supabase client directly because they depend on `window.location.origin` for redirect URLs.

## Services
- `lib/auth/auth-client.ts` — `AuthService`, the **browser** calls (password
  and Google sign-in, sign-up, reset email, `updatePassword`), which fetch the
  Supabase client on demand (`preloadAuth` warms it from the forms). It lives outside
  `lib/services` because everything there is `server-only`.
- `lib/services/auth-server.ts` — `requireAuth[Cached]`, `requireAdmin[Cached]`,
  `requireProvider`, `requireAdminOrRedirect` (redirects only on an
  unauthorized/forbidden error; a database failure is rethrown, not disguised
  as a bounce to the dashboard).

## Schemas — `/schemas/`
- `user.ts`
- `auth.ts` — `loginSchema`, `signupSchema`, `forgotPasswordSchema`, `updatePasswordSchema` (+ `Data` types) backing the RHF auth forms. New passwords need 8+ characters — the sign-up form already said so while the schema accepted one.

## Types — `/types/`
- `user.ts`

## Components
- `app/(auth)/layout.tsx` — the frame the four pages share (brand link, centred column, `AuthAside`); the route group leaves the URLs as they are
- `components/auth/login-form.tsx`
- `components/auth/signup-form.tsx`
- `components/auth/forgot-password-form.tsx`
- `components/auth/update-password-form.tsx`
- `components/auth/google-button.tsx` — `GoogleButton`, the Google sign-in of the login and sign-up forms
- `components/auth/auth-aside.tsx` — `AuthAside`, the decorative right half from `lg` up

All four forms use `Alert` for form-level errors and `Field` + `FieldError` with
`aria-invalid` for field errors.

## DB tables
- `auth.users` (Supabase managed) — referenced by `users` via FK
- `users` — `role` and `updated_at` are NOT NULL and `created_at` exists since migration 0074 (rows from before it carry the migration's time). The `handle_new_user` trigger inserts no role: the column default (`user`) does

## Notes
- **Three roles, and the role answers exactly one question**: may this account
  create investment methods? `user` (client) → no, `provider` → yes, `admin` →
  yes, plus impersonation and the admin area. **Which** methods somebody runs
  is NOT in the role — that is `investment_methods.owner_user_id`, and every
  ownership check reads it. Restating ownership in the role would give two
  sources of truth that can disagree.
- `UserRole` in [`types/user.ts`](../../types/user.ts) is the single definition,
  derived from the `USER_ROLES` tuple there; `schemas/user.ts`'s `userRoleEnum`
  is `z.enum(USER_ROLES)` and re-exports the type rather than redefining it (a
  second two-value copy there is what had made `provider` unreachable). The
  union was previously spelled out by hand in ten files, which is how a new
  role ends up half-added; `nav-config`'s `Role` is now an alias of it.
- **Impersonation refuses admin targets in both directions.** The action blocks
  starting one, and `loadEffectiveContext` re-checks on every read — a role can
  change while a session is live, and without the second check a promotion
  would leave the cookie granting admin-as-admin access for the rest of its
  30-minute life.
- **Starting or stopping an impersonation revalidates one page**, `/portal/admin/users`, not the root layout: any revalidation makes the browser drop every page it holds (they were drawn for the other account), while the root layout also expired every cached provider feed for every user.
- **Signing out ends impersonation.** `signOutAction` deletes `cg_impersonating`
  itself: Supabase's `signOut` clears only its own cookies, so an admin who
  signed back in within the cookie's 30 minutes silently resumed impersonating.
- **Route handlers don't use the `require*` gates.** Their throw reaches the
  client as a 500, and the proxy only redirects signed-out requests off
  `/portal`. A handler calls `getEffectiveContext()` and answers 401 itself, as
  `GET /api/portfolio/export` does.
- Conventional Commits scope: `auth`
- **Every `?next=` goes through `safeNextPath`** ([`lib/auth/safe-next.ts`](../../lib/auth/safe-next.ts)) — the OAuth callback, the login form and the sign-up form. "Starts with `/`, not `//`" was not enough: URL parsers read a backslash as a slash and drop tabs, so `/\evil.com` and `/<tab>/evil.com` resolved to evil.com. The helper refuses backslashes and control characters and requires the resolved URL to stay on the same origin. The proxy also bounces a signed-in user off `/forgot-password` and matches `/portal` exactly. The login page renders the sign-up hand-off `?message=`.
- **Every** server action across the app must wrap its handler in
  `authenticatedAction` or `adminAction`. If you add a new module, follow this
  pattern.
- See [`/app/actions/AGENTS.md`](../../app/actions/AGENTS.md) and
  [`/lib/services/AGENTS.md`](../../lib/services/AGENTS.md) for the canonical
  patterns.
- The three auth forms use react-hook-form + `zodResolver` with schemas from
  `/schemas/auth.ts`; submit buttons disable on `isSubmitting`.
- **Google OAuth requires Supabase dashboard config** (not in this repo):
  Auth → URL Configuration must allow-list every `redirect_to` origin —
  `http://localhost:3000/auth/callback` for dev (`pnpm dev`'s port) and
  `https://allstars-galaxy.vercel.app/auth/callback` for prod. A `redirect_to`
  missing from the allow-list makes Supabase fall back to the Site URL after
  the Google handshake, dropping the code exchange (symptom: Google login
  "does nothing" / lands logged-out).
- **One session check per request** (2026-11-23). `proxy.ts` verifies the session with `getClaims()` and hands the user (`id`, `email`, `user_metadata`) to the request's server code in the `x-session-user` header (`lib/auth/session-header.ts`), deleting any copy the browser sent; `getCurrentUser` reads it before falling back to `getUser()`. The role and the switched-off modules come from one cached read of the user's row (`getUserAccessRow`). Local build, warm: first byte ~570 → ~290 ms per page. While Supabase signs with the legacy shared secret, `getClaims()` still asks Supabase once; after moving the project to an asymmetric signing key (Supabase dashboard → JWT signing keys) it checks the token locally and that round trip goes too.

- **Session trail and the forged header (2026-12-03).** `startImpersonationAction` / `stopImpersonationAction` write `session.start` / `session.stop` to `impersonation_logs` (`logImpersonationSession`), so an admin who only read still leaves a trace. The proxy now runs on `/images/` and `/f1/teams/` too and returns early there after dropping `x-session-user`: left out of the matcher, a request to those paths kept a header the browser forged. `isActingAdmin` (`lib/access/acting-admin.ts`) is the one spelling of "admin, not impersonating". `httpUrlSchema` (`schemas/common.ts`) is the address type for anything rendered as an `href`: http(s) only.
- **A refused sign-up stays refused** (2026-12-06). While signups are closed the OAuth callback remembers the account it turned away (`rememberRefusedSignup` / `wasRefusedSignup`, `app_state` key `refused_signup:<id>`), so it is refused again on a later sign-in instead of passing as an old account. A sign-in while signups are open forgets the refusal (`forgetRefusedSignup`), and a marker that cannot be read or written never decides the sign-in. Supabase's own *Allow new users to sign up* toggle remains the enforcement.
