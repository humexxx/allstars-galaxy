# Spacing & layout

The companion to [`TYPOGRAPHY.md`](./TYPOGRAPHY.md): how padding, margin, gap and
the app-shell offsets are standardized. **Read this before adding spacing to any
UI.**

## TL;DR

1. **Reuse the Tailwind scale. Never use arbitrary `[...]` spacing.** No
   `p-[13px]`, no `mt-[22px]`, no `gap-[10px]`. The base unit is **4px** (`1` =
   `0.25rem`); every spacing utility is a multiple of it. If a one-off value
   feels necessary, you're almost always reaching for the wrong step — pick the
   nearest scale step instead.
2. **The portal rhythm is the `*-6` (24px) / `*-2` (8px) family.** `gap-6` /
   `space-y-6` separate sections; `gap-2`–`gap-4` separate items within a row or
   list; `p-4`–`p-6` pad cards. Prefer the common steps **`1 2 3 4 6 8 12`**;
   reach for larger steps (**`16 24`**) only on the marketing landing, which
   breathes at a bigger rhythm than the dense portal.
3. **Page padding is centralized — don't reinvent it per page.** Every portal
   route renders [`PortalPageContainer`](../components/portal/page-container.tsx),
   which owns the outer padding and max-width. Put page content inside it; don't
   add your own outer `px-*`/`py-*` shell on a page.

## The app shell scrolls differently on a phone

Below `md` the **document** is the scroller: `app/portal/layout.tsx` uses
`min-h-svh` and its `<main>` drops `overflow-auto`. That is what lets the
browser's own pull-to-refresh work — the gesture only fires when the root
scroller is overscrolled at the top, and a shell pinned to `h-svh` with the
content in an inner `overflow-auto` never gives it the chance. `globals.css`
matches: `overscroll-behavior-x: none` everywhere (horizontal chaining runs
into the back-swipe), vertical left alone below `md` — `none` *or* `contain`
on the viewport is what disables pull-to-refresh.

From `md` up the shell goes back to a fixed-height app frame with its own
scrolling pane, which is what keeps the header (and, from `lg`, the sidebar) in
place, and `overscroll-behavior: none` returns because the document edge is
never reached.

**The sidebar shows from `lg` (1024px), not `md`.** Below it — phones and
tablets — it is a sheet opened from the header's button (`SidebarTrigger`,
`lg:hidden`); `useIsBelowLg()` in `hooks/use-mobile.ts` decides, apart from
`useIsMobile()` (768px), which still picks bottom sheets over dialogs. A fixed
192px sidebar left a 768px tablet 576px of page. Anything sized against "the
sidebar showing" reads `lg:`; the scroll model above stays at `md`.

So on a phone nothing clips the page sideways, and **every horizontal scroller
is `relative`**. An `sr-only` label is `position: absolute`: inside a scroller
that is not positioned, its containing block is an ancestor outside it, so the
labels of the cards scrolled out of view escape the scroller's clipping and
widen the whole page (the dashboard's news rails made it 969px wide on a 375px
phone). From `md` up the inner pane hid it.

## Dialogs on a phone

- **Override `DialogContent`'s width from `sm:` up, never unprefixed.** The
  component ships `max-w-[calc(100%-2rem)] … sm:max-w-md`; that first class is
  the 16px gutter a phone needs. A bare `max-w-2xl` replaces it at *every*
  width through `tailwind-merge`, so the dialog runs edge to edge on a 390px
  screen. Write `sm:max-w-2xl`.
- **A control with a button beside it uses `min-w-0 flex-1`, not `w-full`.**
  In a flex row `w-full` means "100% of the row" and ignores the sibling, so
  the pair overflows by the button's width — which is where a dialog's
  horizontal scrollbar comes from. Better still, put the button *inside* the
  control with `InputGroup` + `InputGroupAddon` (see `components/ui/date-field.tsx`),
  which is what shadcn provides for it and cannot overflow at all.


## Page content container

[`components/portal/page-container.tsx`](../components/portal/page-container.tsx)
is the single source of truth for page-level padding and width:

```
mx-auto flex w-full max-w-7xl flex-1 flex-col gap-6 px-4 pt-2 pb-6 sm:px-8 sm:py-8 lg:px-12
```

- **Horizontal:** `px-4 sm:px-8 lg:px-12` (16 → 32 → 48px gutters). What the
  app header draws at its left (a phone's page title, the greeting, the first
  area tab's word) starts on the same edge.
- **Vertical:** `pt-2 pb-6 sm:py-8`. On a phone the app bar above already names
  the page (`PhoneHeader`), so the content starts 8px under it; a caller with
  no such bar (the shared trip) adds `max-sm:pt-6`.
- **Section rhythm:** `gap-6` (24px) between direct children.
- **Width:** `max-w-7xl` (1280px) on **every** portal route — the width
  `/portal/finance/plans` was laid out in — so the column never jumps between modules.
  The component takes no width prop. A block that needs a shorter measure (a
  form, a paragraph) caps itself inside the container; the page never does.

| Route | Width |
| --- | --- |
| Every `/portal/**` page, plus its `loading.tsx` / `error.tsx` | `max-w-7xl` |
| `/trips/[token]` (public share, outside the portal) | `max-w-5xl`, to match its own top bar |

The string is **mobile-first**: the unprefixed step is the phone value and `sm:`
pins the desktop one. If you ever retune it, step the base down from desktop —
don't leave a single unprefixed value that phones inherit (see the
[responsive-ui skill](../.claude/skills/responsive-ui/SKILL.md)).

### Where to render it

**Each route renders its own container.** It used to sit in
`app/portal/layout.tsx` and sniff `usePathname()` to widen `/portal/finance/plans`,
which buried a list of special-cased routes inside the shared shell and forced
the whole container to be a client component. Now:

- Several routes under one segment → put it in that segment's `layout.tsx`
  (see `app/portal/{entertainment,admin,plans}/layout.tsx`).
- A one-off route → wrap the page's own return.

Exactly one container per route: nesting two would double the padding.
Never fork the padding string or give one route its own width — a grid that
looks sparse at 7xl gets another column at a container breakpoint (`@5xl:`),
not a narrower page.

## App-shell offsets (header + sidebar)

The header height, the sidebar's top offset and its top breathing are coupled —
change one, change the others (the separator's `top-18` follows the breathing):

| Piece | Value | Where |
| --- | --- | --- |
| Header height | `h-14` (56px) | [`app-header.tsx`](../components/app-header.tsx) |
| Sidebar top offset | `top-14` + `h-[calc(100svh-3.5rem)]` | [`app-sidebar.tsx`](../components/app-sidebar.tsx) |
| Sidebar content top breathing | `pt-18` (72px) | [`app-sidebar.tsx`](../components/app-sidebar.tsx) |
| Sidebar left inset | `px-2` (8px) | [`app-sidebar.tsx`](../components/app-sidebar.tsx) |
| Sidebar nav row height / gap | `h-8` / `gap-0.5` | [`app-sidebar.tsx`](../components/app-sidebar.tsx) |
| Sidebar width | `--sidebar-width: 12rem` (192px; shadcn's default is 16rem) | [`app/portal/layout.tsx`](../app/portal/layout.tsx) |
| Sidebar separator | 1px `bg-sidebar-border` hairline, `top-18` to `bottom-6`, faded over its outer quarter at each end (`mask-y-from-75%`) | [`app-sidebar.tsx`](../components/app-sidebar.tsx) |
| Plan panel (xl) | `h-[max(40rem,calc(100svh-11.5rem))]`: the screen less the header (3.5rem), the page's top padding + plan header row + gap (6rem) and its bottom padding (2rem) | [`plan-projection-panel.tsx`](../components/finance/plan-projection-panel.tsx), [`plans/[id]/loading.tsx`](../app/portal/finance/plans/[id]/loading.tsx); the trading journal reuses it ([`trading-journal-view.tsx`](../components/finance/trading/trading-journal-view.tsx), [`trading/loading.tsx`](../app/portal/finance/trading/loading.tsx)) |

The header has **no bottom border** — the shell reads as one flat surface (the
shadcn-docs look). The sidebar is set off by a **hairline that starts where the
nav does** (`top-18`, the content's top breathing), stops short of the bottom and
fades out towards both ends: a rule beside the links, not a wall from the header
down. The sidebar is 12rem
because the labels are short and every rem it gives back pulls each page's
centred column towards the middle of the window.
The `h-[calc(...)]` on the sidebar is the one sanctioned arbitrary value: it's a
computed height, not a spacing step.

### Sticky inside a page

The header is pinned from `md` only, and there it sits outside the scrolling
`<main>`; on a phone it scrolls away with the page, unless the page put a way
back in it (`PhoneHeader` with `back`), which pins it: anything sticky under
that adds `max-md:top-14`. Otherwise the top of the scroller is free and a
sticky element sits at **`top-0`**, and later offsets stack on it.

The sports hub is the one user so far — a single page scroll, no inner
scrollers:

| Piece | Value | Where |
| --- | --- | --- |
| Sport bar (the tabs row; the name row above it scrolls away) | `h-12` (48px) at `top-0`, `z-20`, opaque `bg-background` + `border-b` | [`sport-shell.tsx`](../components/entertainment/sports/shared/sport-shell.tsx) |
| Scroll margin (focus and `scrollIntoView` land below the bar) | `scroll-margin-top` of `--spacing(12)` (48px, the bar), on everything after `[data-sport-tabs]` (`[data-sport-tabs] ~ * *`). A margin on the content, not padding on the scroller, which would count the stuck bar as hidden and scroll each time a tab took focus | [`globals.css`](../app/globals.css) |
| Day headings | `top-12` (the bar), `z-10`, at least `min-h-8 sm:min-h-9` (a `SectionHeading`'s height, so the table beside them starts level); no `scroll-mt-*` of their own, the rule above clears the bar | [`matches-by-date.tsx`](../components/entertainment/sports/shared/matches-by-date.tsx) |
| Overview side table (from `@2xl`) | `top-12` (the bar, its label level with a stuck day heading); `bottom-6 self-end` once taller than the room below the bar | [`overview-split.tsx`](../components/entertainment/sports/shared/overview-split.tsx) |

Change the bar's height and move the two rows under it, and the scroll
margin, by the same amount. Never add a `scroll-mt-*` under the bar as well:
it would replace the rule's margin, not add to it, and pin that one element
to another offset.

## Cards & sections

- Card padding comes from the shadcn `Card`/`CardHeader`/`CardContent`
  primitives — don't override it with custom `p-*` unless a design genuinely
  needs it.
- **To line figures up across a row of cards, pin them to the bottom**
  (`mt-auto` on `CardContent`), don't try to equalise the headers. Cards in a
  grid row already stretch to a common height, so bottom-aligned content lines
  up whatever the title and description do — and a title that wraps to two
  lines in one card is enough to break any header-height scheme. Keep variable
  status (badges, notes) *above* the figures for the same reason: anything
  below them shifts them up in whichever card happens to have it.
- **`Card` clips its children (`overflow-hidden`).** Anything meant to straddle
  its edge — a chip at `-top-2.5`, a notch, a floating label — renders sliced in
  half if it is a *child*. Make it a sibling instead: wrap the card in a
  `relative` container and position the badge against that.
- On a phone (`max-sm`) every card pads 16px, not 24px, and its parts sit
  16px apart: 48px of side padding in a 343px card was a seventh of the
  screen. It is in the primitive, as `--card-pad` (`app/globals.css`); do not
  repeat it per card. It is a variable and not a `max-sm:` class because a
  breakpoint class beats a caller's plain `pt-0` or `gap-3` on a phone.
- **Never add `pt-6` to `CardContent`.** `Card` already carries the vertical
  padding (`py-6`, or `py-4` at `size="sm"`); `CardContent` supplies only the
  horizontal `px-6`. Adding `pt-6` therefore *doubles* the top gap to 48px
  instead of setting it, which reads as a stray band of empty space above the
  first line of content. It is an easy mistake because the class looks like it
  is establishing padding rather than stacking on top of it — five components
  in this repo had it. A card with no `CardHeader` needs no top padding at all:
  `<Card><CardContent>` is already correct.
- Stack related blocks with `flex flex-col gap-4`/`gap-6`; lay rows out with
  `gap-2`/`gap-3`/`gap-4`. **One property for both axes**, which is what the
  shadcn skill asks for and what the shadcn components themselves use.
  `space-y-*` is the older form: it works by giving every child but the first a
  top margin, so it fights `:first-child` rules, does nothing for a wrapping
  row, and collapses against a child's own margin.

  Converting is **not** a rename. `gap` does nothing outside a flex or grid
  container, so `space-y-4` becomes `flex flex-col gap-4` — dropping the
  `flex flex-col` silently removes the spacing. And a block that becomes a
  flex container gives its children `min-width: auto`, which is how a
  scrolling rail ends up widening its own column: pair the change with
  `min-w-0` on anything that must be allowed to shrink.

  `components/travel/**` is converted. The rest of the app still uses
  `space-y-*` and is fine to leave until it is touched — a half-converted
  file is worse than a consistent old one.

## Surfaces & radius (the flat tonal look)

- **One radius token, and pills.** `--radius` is 12px, so `rounded-md`
  (fields, filter chips) is 10px, `rounded-lg` (menus, snackbars) 12px,
  `rounded-xl` (cards, the floating action) 16px and `rounded-3xl` (dialogs,
  bottom sheets) 28px. Buttons, tabs, toggle groups and the sidebar's items are
  pills (`rounded-full`) whatever the
  token. Never write a pixel radius; pick the step that names the surface.
- **Tone, not edges.** The look follows Google's AI surfaces: the page is the
  plain `--background` (white by day, slate at night), and a card or panel is a
  step of tone on it (`--card`, `--sidebar`) with no ring and no shadow. A
  border is for what sits INSIDE a card (a nested panel, a field, an outline
  button). The one accent is blue (`--primary`); at night a filled control is
  the pale blue with navy text (`--primary-fill` / `--primary-foreground`).
- **The shell.** The sidebar is a panel the full height of the window with the
  brand, the fold control and Search at its head and Settings at its foot;
  folded, it is away and the header carries the way back. The header sits over
  the content column only: the current area's pages as plain words on the left
  (`AreaTabs`), search, theme and the account on the right. The page is plain:
  no backdrop.
- **Selected is tonal blue.** Whatever is chosen — the nav item you are on, a
  segment, a tab, a chip, the phone bar's mark — is
  `bg-primary-container text-primary-container-foreground`, and so are a second
  button (`secondary`) and the phone's floating action. Solid `--primary-fill`
  is kept for a page's one main action and for what is switched on (`Switch`,
  `Checkbox`). An option card that
  holds secondary text is the exception: `border-primary bg-primary/5` around
  its radio, since muted ink does not read on the container at night.
- **Press feedback is the state layer.** A control carries `state-layer`
  (`globals.css`): 8% of its own ink over its fill under the pointer, 12% while
  held, and a ripple from where it was pressed (`RippleHost`, mounted once in
  the root layout; none under reduced motion). `Button`, `Toggle`, tabs and nav
  items have it. A new pressable takes the class; it does not take a
  `hover:bg-*` of its own as well.
- **A field is outlined.** `border-outline` (3:1 on every surface) with nothing
  inside, and 2px of `--primary` when focused, not a glow. A picker's trigger
  that stands among fields is `Button variant="field"`, never `outline`, which
  is a pill. `--border` only divides.
- **Control height is 40px** (`h-10`) for `Button`, `Input`, `SelectTrigger`
  and `InputGroup` alike, so a field and the button beside it line up. `sm`
  (32px) is for toolbars and table rows. Skeletons for a form row are `h-10`.
- **`sm` is a desktop density; a phone steps it up for a thumb.** Below `sm`
  (640px) `Button size="sm"` / `"icon-sm"` and `SelectTrigger size="sm"` are
  36px, and a `size="sm"` `ToggleGroup` gets the default 40px track, whose
  26px segments a thumb kept missing. Inside that track a segment is still
  34px tall, so on a touch screen it also answers in the track's padding above
  and below it (an `::after` in `ToggleGroupItem`), and a segment must be 36px
  wide too: an icon-only one takes `max-sm:px-2.5`, a two-or-three-letter one
  (`1M`, `YTD`) `max-sm:px-3`. `xs` / `icon-xs` keep their 24px look —
  they sit inside a line of text — and on a touch screen (`pointer-coarse`)
  reach 36px through an invisible `::after` hit area, as `Switch` does. A
  target that is not a `Button` — a text link on a line of its own, a
  carousel's dots — takes the same area by hand (`relative
  pointer-coarse:after:absolute pointer-coarse:after:inset-x-0
  pointer-coarse:after:-inset-y-2`), growing only away from its neighbours. So
  write `size="sm"` once and let the kit step it; never pin a small control to
  `h-8` at every width. The step is `max-sm:`, never a desktop `sm:` value:
  a caller's own height (`h-6`, `size-9`) holds from `sm` up exactly as it
  did, and a `sm:` value in the kit outranked it on every desktop. A caller
  that must keep its height on a phone too says so with `max-sm:`. A row that must keep its height on a phone (a pinned
  toolbar) is the exception and says why. `TooltipContent` takes no pointer
  events on a touch screen: a tap focuses the trigger, which opens the
  tooltip mid-tap over the top of that hit area, and the click went nowhere.
- **Nothing lifts on hover.** No shadow that appears or deepens, no upward
  move, no card that scales. A hovered card darkens its ring
  (`hover:ring-foreground/25`) or tints its background (`hover:bg-muted/40`);
  a detail inside it may move (the arrow of a link card steps forward, its
  photo draws nearer inside its clipped frame: the trip cards).
- **A touch screen never hovers.** A tooltip on something that is not a
  control (a column heading's definition, the focusable `span` that explains
  a disabled button) opens on a tap there, through `TooltipTrigger`; a
  button's tooltip only names it, so its tap just acts. Nothing a phone needs
  may live only in a tooltip on a control, in `title`, or behind
  `group-hover`. Text fields stay 16px on a touch screen at every width
  (`md:pointer-fine:text-sm` in `Input`, `Textarea` and `CommandInput`): under
  16px iOS zooms the page on focus, and a phone on its side is wider than `md`.
- **The hardware's edges.** The root layout sets `viewportFit: "cover"`, so
  the page paints under the home indicator and, on its side, the notch.
  `html` pads itself clear of the notch (not `body`, whose padding a dialog's
  scroll lock zeroes); anything pinned to an edge clears its
  inset with `pb-safe-N` / `pl-safe-N` / `pr-safe-N` / `bottom-safe-N`
  (`globals.css`): the larger of step N and the inset, `-0` for the bare inset
  under a container whose children already pad. `DialogContent`'s phone sheet,
  `SheetContent` and `Toaster` already do; a new floating button or bar does
  the same instead of `bottom-4`.
- **One hand on a phone.** Below `md` the portal is driven from the bottom
  edge: `MobileDock` (`components/portal/mobile-dock.tsx`) is the navigation
  as a full-width bar (Home, the pages of the current area, Menu; the menu is a bottom sheet with
  every page, theme, search, settings and log out). The menu's pages are one
  four-column grid under their full names (`menuGroups`, admin pages in a row
  of their own), sized to fit without scrolling: a grid that scrolls and stops
  at a row's edge hides the pages below it. The header keeps only
  the title and scrolls away with the page (it is pinned from `md` only, so
  nothing sticky on a phone offsets itself by the header's height). `bottom-safe-N` already adds the dock's height
  (`--dock-clearance`, 0 where there is no dock), so anything pinned with it
  rides above the dock, and the page ends with `pb-dock`. A page's main
  action goes in `ThumbBar` (`components/portal/thumb-bar.tsx`): in place
  from `md` up, floating above the dock's corner on a phone, one copy either
  way. One action per page. Secondary actions go in a phone's top bar, beside
  the title, not on a row of their own above the content: `PageHeader`'s
  `phoneActions` takes them as icon buttons (`size="icon"`, 40px, each with an
  accessible name), with a rare one, or one that needs words, in a "..." menu.
  Their copies in `actions` are `hidden md:inline-flex`; that literal `hidden`
  is what lets the empty header row fold away on a phone. A page with a way
  back fills the bar through its own `PhoneHeader` instead. A sheet's
  submit row that can scroll away is `max-sm:sticky max-sm:bottom-0`
  (`sheetFooter` from `components/ui/dialog.tsx` is that row). A confirmation
  (`AlertDialog`) is a bottom sheet on a phone too.
- **A calendar on a phone is a month to pick from, not to read.** A 45px
  cell cannot hold a name and an amount, so a narrow calendar shows the day
  number and a mark that something is there (a dot per kind, a tint for a
  result), and the picked day is written out in full under the month, each
  entry a full-width row with its actions (`DayAgenda` in
  `components/finance/plan-calendar-cell.tsx`, the day list in
  `components/travel/trip-calendar.tsx`, the day card first in the trading
  journal). The wide calendar keeps its chips and bars; the journal's
  narrow one keeps its bars as marks that ignore a finger.
- **A chart's readout does not sit under the finger.** `ChartTooltip`
  (`components/ui/chart.tsx`) pins itself to the top of the chart on a coarse
  pointer; under a mouse it follows the cursor as before. Use it for every
  recharts tooltip rather than the library's own.
- **A popover fits the screen.** `PopoverContent` caps itself at the room
  Radix measures on its side and scrolls past it; a `Command` inside gives
  way in its list. A month calendar is taller than a phone held sideways.
- **Segmented controls are one component.** A switch between views of the
  same thing (range, unit, list/calendar) is `ToggleGroup` — its default
  variant is the same grey track and tonal segment as `TabsList`, `h-10`
  (`size="sm"` → `h-8` from `sm`). `Tabs` only when each option owns a `TabsContent`
  panel; a `TabsList` with no panels points `aria-controls` at nothing. Chip
  filters are `ToggleGroup type="multiple" variant="outline"`: 10px corners,
  and a chosen one is tonal and ticked. Chips sit 8px apart, and on a touch
  screen each answers 4px above and below what is drawn, so a 32px chip is a
  40px target; a smaller one widens that itself (`-inset-y-2` on an `h-6`).
- **Empty and status surfaces.** "Nothing here yet" inside a card or list is
  `EmptyState` (a quiet tonal panel, its icon in a tonal circle; dashes are for
  a drop target or a draft); a whole-page empty or not-found state is
  `EmptyState variant="card"`. An inline message — form error, sample-data
  notice, success confirmation — is `Alert` with the matching variant, not a
  hand-tinted `div`.
- **Icons inside controls carry no size or margin.** `Button`,
  `DropdownMenuItem`, `Badge` and `TabsTrigger` size their icons and gap them
  from the label; `mr-2 h-4 w-4` on the icon only fights that. Icon-only row
  actions are `size="icon-sm"`.
- **A toast is a snackbar.** The other theme's surface (`--inverse`), bottom
  left on a desktop; at the top on a phone, whose bottom edge holds the
  navigation, the floating action and every sheet's buttons.
- **Dialogs are sheets on a phone.** Below `sm`, `DialogContent` pins to the
  bottom edge with a grabber and slides up; from `sm` it is the centred card.
  Nothing to opt into — but do not fight it with `top-*` overrides, and do not
  add `max-h-[..vh] overflow-y-auto`: `DialogContent` already caps its height
  and scrolls.
- **System colours.** `--primary` is system blue (a step deeper, so white
  labels on it reach 4.5:1), `--destructive` system red,
  `--success` system green, `--warning` system
  orange. Status text and tints use these tokens (`text-success`,
  `bg-destructive/10`, `border-warning/30`), never raw `emerald-*` / `rose-*` /
  `amber-*` steps — the tokens already carry their dark-mode value. The light
  steps sit deeper than Apple's swatches on purpose: they are read as small
  text on white far more than as fills, and systemGreen itself is 2.3:1 there. The chart
  palette is separate and validated; it does not follow these. A solid fill
  under a `primary-foreground` label is `bg-primary-fill`, not `bg-primary`:
  in dark mode #0A84FF reads well as text on a card but carries a white label
  at 3.1:1, so the fill takes the deeper blue. Tints are
  always `/10` fills and `/30` borders (`dark:bg-X/20`), which is what the
  `success` / `warning` / `info` `Badge` and `Alert` variants use.

## Adding a new step

Don't. Use the nearest existing scale step. If a recurring need is real (e.g. a
new shell offset), add it as a documented value here and in the owning component
— never as a scattered arbitrary `[...]` value.
