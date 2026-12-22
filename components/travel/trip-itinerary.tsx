"use client";

import { useMemo, useOptimistic, useState, useTransition } from "react";
import {
  DndContext,
  KeyboardSensor,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
  type DragEndEvent,
} from "@dnd-kit/core";
import {
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import {
  GripVertical,
  ListOrdered,
  Minus,
  ExternalLink,
  Plus,
  Check,
  ArrowDown,
  ArrowUp,
} from "lucide-react";

import { reorderTripItemsAction } from "@/app/actions/travel";
import { runAction } from "@/lib/actions/run";

import { Button } from "@/components/ui/button";
import {
  Card,
  CardAction,
  CardContent,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Heading, Mono, Text } from "@/components/ui/typography";
import { EmptyState } from "@/components/ui/empty-state";

import type {
  TripItemWithStops,
  TripWithRelations,
  TripMemberView,
  TripPhoto as TripPhotoRow,
} from "@/types/travel";
import type { TripPreview } from "@/types/travel-assistant";

import { formatDiscount } from "@/lib/travel/discount";
import {
  dayGroupLabel,
  moneyRange,
  runsUntil,
} from "@/lib/travel/format";
import { ActivityVideo } from "@/components/travel/activity-video";
import { ItemItinerary } from "@/components/travel/item-itinerary";
import { UnitArithmetic } from "@/components/travel/unit-arithmetic";
import { itemCost } from "@/lib/travel/pricing";
import { reorderDay, withDayOrder } from "@/lib/travel/reorder";
import { formatShortDay } from "@/lib/utils/date";
import { CategoryIcon, categoryMeta } from "@/components/travel/category";
import { currencyOf, isForeign } from "@/lib/travel/currency";
import { TripPhoto } from "@/components/travel/trip-photo";
import { readerCost, viewerItems, type ItineraryViewer } from "@/lib/travel/viewer";
import { cn } from "@/lib/utils";
import {
  PendingBadge,
  pendingDelay,
  pendingRowClass,
  usePendingMark,
  useSettledKeys,
  usePendingProposal,
  usePendingTrip,
} from "@/components/travel/assistant/pending-preview";
export type { ItineraryViewer };

import { Badge } from "@/components/ui/badge";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { ThumbBar } from "@/components/portal/thumb-bar";
import { deferred, useWarm } from "@/components/ui/deferred";

const NO_DATE_KEY = "__no_date__";

// Long, and only ever inside a dialog: fetched once the page is idle.
const loadItemForm = (): Promise<typeof import("@/components/travel/item-form")> =>
  import("@/components/travel/item-form");
const ItemForm = deferred(() => loadItemForm().then((mod) => mod.ItemForm));

function groupByDay(
  items: TripItemWithStops[],
  partySize: number,
  viewer: ItineraryViewer | null,
  /** Rows on show that do not count: ones a previewed proposal removes. */
  ghosts: ReadonlySet<string> = new Set()
): Array<{
  key: string;
  label: string;
  items: TripItemWithStops[];
  low: number;
  high: number;
}> {
  const groups = new Map<string, TripItemWithStops[]>();
  for (const item of items) {
    const key = item.scheduledOn ?? NO_DATE_KEY;
    const arr = groups.get(key);
    if (arr) arr.push(item);
    else groups.set(key, [item]);
  }
  // Real dates first (ascending), unscheduled bucket last.
  const dateKeys = [...groups.keys()].filter((k) => k !== NO_DATE_KEY).sort();
  if (groups.has(NO_DATE_KEY)) dateKeys.push(NO_DATE_KEY);
  return dateKeys.map((key) => {
    const arr = groups.get(key)!;
    // Both ends, summed from the same figures the rows show, so the subtotal
    // is always the visible arithmetic. It used to take `tripCost(...).low`
    // and report a $600–$800 flight plus a $200–$400 hotel as a flat $800.
    let low = 0;
    let high = 0;
    for (const item of arr) {
      if (item.price === null || ghosts.has(item.id)) continue;
      const cost = readerCost(item, partySize, viewer);
      low += cost.low;
      high += cost.high;
    }
    const label =
      key === NO_DATE_KEY ? "Unscheduled" : dayGroupLabel(key, runsUntil(arr));
    return { key, label, items: arr, low, high };
  });
}

/**
 * The pictures a previewed proposal adds to an item or takes off it.
 *
 * A photo is a row of its own, so the item it sits on carries no mark: drawn
 * as it would be, two new pictures looked like two pictures that had always
 * been there, and nothing on the page said what Apply was about to do.
 */
function photoChanges(
  item: TripItemWithStops,
  preview: TripPreview
): { added: Set<string>; removed: TripPhotoRow[]; count: number; label: string } {
  const added = new Set(item.photos.filter((p) => preview.marks[p.id] === "add").map((p) => p.id));
  const removed = preview.removed.photos.filter((p) => p.itemId === item.id);
  const said = [
    added.size > 0 && `${added.size} new ${added.size === 1 ? "photo" : "photos"}`,
    removed.length > 0 && `${removed.length} ${removed.length === 1 ? "photo" : "photos"} removed`,
  ].filter(Boolean);
  return { added, removed, count: added.size + removed.length, label: said.join(" · ") };
}

const itemsOf = (trip: TripWithRelations): TripItemWithStops[] => trip.items;
/** What makes an added row the same row once it is saved under its real id. */
const itemSign = (item: TripItemWithStops): string =>
  [item.title, item.category, item.scheduledOn ?? "", item.price ?? ""].join("\u0000");

type TripItineraryProps = {
  trip: TripWithRelations;
  /** Travellers the per-person prices apply to. Defaults to one until the
   *  trip has members — a plan for nobody is not a thing. */
  partySize?: number;
  /** Whose money the figures are in. Null shows what the trip costs. */
  viewer?: ItineraryViewer | null;
};

/**
 * The trip's one main action, with its form. Adding and editing open the same
 * dialog. Both views of the trip render it: the calendar had no way to add.
 */
export function AddItemButton({
  trip,
}: {
  trip: Pick<TripWithRelations, "id" | "startDate" | "currency" | "members">;
}): React.ReactElement {
  const [adding, setAdding] = useState(false);
  useWarm(loadItemForm);
  return (
    <>
      <ThumbBar>
        <Button size="sm" onClick={() => setAdding(true)}>
          <Plus /> Add item
        </Button>
      </ThumbBar>
      <Dialog open={adding} onOpenChange={setAdding}>
        <DialogContent className="sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>Add to the itinerary</DialogTitle>
            <DialogDescription>
              A flight, a hotel, a cruise — anything with a date, a link or a price.
            </DialogDescription>
          </DialogHeader>
          <ItemForm
            tripId={trip.id}
            defaultDate={trip.startDate}
            currency={trip.currency}
            travellers={trip.members}
            onDone={() => setAdding(false)}
          />
        </DialogContent>
      </Dialog>
    </>
  );
}

export function TripItinerary({
  trip,
  partySize = 1,
  viewer = null,
}: TripItineraryProps) {
  // The order the reader just dragged a day into, shown until the server's
  // comes back: a row that snapped back for a round trip read as a refusal.
  const [ordered, setOrdered] = useOptimistic(trip.items);
  const [, startReorder] = useTransition();
  useWarm(loadItemForm);
  const sensors = useSensors(
    // A few pixels of travel first, or every press on the handle is a drag.
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates })
  );
  // A previewed proposal's removals stay on the page, crossed out, where
  // they were — and out of every total.
  const pending = usePendingTrip();
  const settling = usePendingProposal()?.settling ?? false;
  const removed = useMemo(() => pending?.removed.items ?? [], [pending]);
  const ghostIds = useMemo(() => new Set(removed.map((i) => i.id)), [removed]);
  /** Only what the selected traveller is part of; the whole plan otherwise. */
  const items = useMemo(
    () => viewerItems([...ordered, ...removed], viewer),
    [ordered, removed, viewer]
  );
  const groups = useMemo(
    () => groupByDay(items, partySize, viewer, ghostIds),
    [items, partySize, viewer, ghostIds]
  );
  const pendingCount = pending
    ? items.filter((i) => pending.marks[i.id] || photoChanges(i, pending).count > 0).length
    : 0;
  let row = 0;
  const keyOf = useSettledKeys(ordered, itemsOf, itemSign);

  const dropInDay = (dayKey: string, shown: string[], event: DragEndEvent): void => {
    if (!event.over) return;
    const day = ordered.filter((i) => (i.scheduledOn ?? NO_DATE_KEY) === dayKey).map((i) => i.id);
    const order = reorderDay(day, shown, String(event.active.id), String(event.over.id));
    if (!order) return;
    startReorder(async () => {
      setOrdered(withDayOrder(ordered, order));
      await runAction(reorderTripItemsAction(trip.id, { itemIds: order }), {
        failure: "Could not reorder the items",
      });
    });
  };

  return (
    <Card>
      <CardHeader>
        {/* On a phone the whose-share badge goes under the heading rather
            than beside it: inline, a name like "Alejandra's share" pushed the
            row against Add item with nowhere left to go. */}
        <CardTitle
          as="h2"
          className="flex flex-col items-start gap-1 sm:flex-row sm:items-center sm:gap-2"
        >
          <span className="flex items-center gap-2">
            Itinerary
            {/* The count belongs with the thing it counts, not in the banner. */}
            {items.length - ghostIds.size > 0 && (
              <Badge variant="secondary" className="text-2xs font-normal">
                {items.length - ghostIds.size}
              </Badge>
            )}
            {pendingCount > 0 &&
              (settling ? (
                <Badge variant="success" className="assistant-settled gap-1 text-2xs font-normal">
                  <Check aria-hidden className="size-3" />
                  {pendingCount} applied
                </Badge>
              ) : (
                <Badge variant="info" className="text-2xs font-normal">
                  {pendingCount} pending
                </Badge>
              ))}
          </span>
          {/* Every price below is one person's, and a reader who missed the
              click upstairs would otherwise read them as the trip's. */}
          {viewer && (
            <Badge variant="outline" className="text-2xs font-normal">
              {viewer.isYou ? "your share" : `${viewer.name}'s share`}
            </Badge>
          )}
        </CardTitle>
        <CardAction>
          <AddItemButton trip={trip} />
        </CardAction>
      </CardHeader>
      <CardContent className="flex flex-col gap-6">
        {groups.length === 0 && (
          <EmptyState
            icon={ListOrdered}
            title="Nothing planned yet"
            description="Add lodging, transport, activities — anything with a link or a price."
          />
        )}

        {groups.map((group) => {
          // What can be put in order: the day's real rows, when there is more
          // than one. Not while a proposal is on show — its crossed-out and
          // incoming rows are not places anything can be dropped.
          const shown = group.items.filter((i) => !ghostIds.has(i.id)).map((i) => i.id);
          const sortable = !pending && shown.length > 1;
          return (
          <section
            key={group.key}
            className="flex flex-col gap-2"
            // A day the proposal empties goes with its last row, heading and all.
            data-pending-leaving={shown.length === 0 ? "" : undefined}
          >
            {/* The band has the rows' own inset, so the subtotal and the
                prices it adds up share one edge. */}
            <div className="-mx-2 flex items-baseline justify-between gap-2 rounded-md bg-muted/60 px-2 py-1.5">
              <Heading level="h6" as="h3">{group.label}</Heading>
              {group.high > 0 && (
                <Mono className="shrink-0 text-xs font-medium text-muted-foreground">
                  {moneyRange(group.low, group.high, trip.currency)}
                </Mono>
              )}
            </div>
            {/* No `divide-y`: the rows are rounded (they are targets), and a
                top border on a rounded box bends up at both ends — every
                separator read as the bottom edge of a floating card. The
                hairline is each row's own, inset to the text. */}
            <DndContext
              id={`itinerary-${group.key}`}
              sensors={sensors}
              collisionDetection={closestCenter}
              onDragEnd={(event) => dropInDay(group.key, shown, event)}
            >
              <SortableContext items={shown} strategy={verticalListSortingStrategy} disabled={!sortable}>
                <ul className="-mx-2 flex flex-col">
                  {group.items.map((item) => (
                    <ItemRow
                      key={keyOf(item.id)}
                      index={pending?.marks[item.id] ? row++ : 0}
                      tripId={trip.id}
                      item={item}
                      currency={trip.currency}
                      partySize={partySize}
                      viewer={viewer}
                      travellers={trip.members}
                      sortable={sortable}
                    />
                  ))}
                </ul>
              </SortableContext>
            </DndContext>
          </section>
          );
        })}
      </CardContent>

    </Card>
  );
}

/** The corner of a picture a proposal adds or removes. Inside it: the frame clips. */
function PhotoMark({ mark }: { mark: "add" | "remove" }): React.ReactElement {
  const Icon = mark === "add" ? Plus : Minus;
  return (
    <span
      className={cn(
        "absolute top-1 right-1 grid size-4 place-items-center rounded-full text-white",
        mark === "add" ? "bg-primary-fill text-primary-foreground" : "bg-destructive"
      )}
    >
      <Icon aria-hidden className="size-3" />
      <span className="sr-only">{mark === "add" ? "New photo" : "Photo being removed"}</span>
    </span>
  );
}

function ItemRow({
  index,
  tripId,
  item,
  currency,
  partySize,
  viewer,
  travellers,
  sortable,
}: {
  /** Whether its day has an order to change: its icon is then the handle. */
  sortable: boolean;
  /** Its place among the previewed rows, so they come in one after another. */
  index: number;
  tripId: string;
  item: TripItemWithStops;
  currency: string;
  /** How many people the per-person prices apply to. */
  partySize: number;
  viewer: ItineraryViewer | null;
  travellers: TripMemberView[];
}) {
  const [editing, setEditing] = useState(false);
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } =
    useSortable({ id: item.id, disabled: !sortable });
  const pending = usePendingMark(item.id);
  const preview = usePendingTrip();
  const settling = usePendingProposal()?.settling ?? false;
  const photos = preview ? photoChanges(item, preview) : null;
  // Untouched itself, but its pictures are changing: the row says so.
  const photosOnly = !pending && photos !== null && photos.count > 0;
  const before = pending?.mark === "change" ? pending.before : undefined;
  const moved = (field: string): boolean => Boolean(before && pending?.fields.includes(field));
  const meta = categoryMeta(item.category);
  const cost = itemCost(item, partySize);
  // A price in another currency is read in that currency, as it was paid;
  // what it comes to in the trip's goes underneath.
  const foreign = isForeign(item, currency);
  const own = currencyOf(item, currency);
  const inOwn = (low: number, high: number): string => moneyRange(low / cost.rate, high / cost.rate, own);

  // The row leads with whatever the day subtotal is adding up, or the two
  // disagree on screen and neither can be checked against the other.
  const mine = readerCost(item, partySize, viewer);
  const repriced = moved("price") || moved("priceMax") || moved("priceUnit");
  const priceWas = repriced && before!.price ? readerCost(before!, partySize, viewer) : null;
  // What a discount took off the figure the row leads with: one traveller's,
  // at their rate, or everybody's added up — which has no single rate.
  const viewerSaved = viewer?.lines.get(item.id)?.saved;
  const discount = viewer
    ? viewerSaved && viewerSaved.high > 0
      ? viewerSaved
      : null
    : cost.saved.high > 0
      ? { percent: null, ...cost.saved }
      : null;

  /**
   * The row is the target, the way the payments list is.
   *
   * Not a `<button>`: the row holds a link, a disclosure and sometimes a video
   * embed, and nesting those inside a button is invalid and unusable with a
   * screen reader. So the container listens, and steps aside for anything
   * that handles its own clicks — and for a click that ends a text selection,
   * which is a read, not a press.
   */
  const openEditor = (e: React.MouseEvent) => {
    const target = e.target as HTMLElement;
    if (target.closest('a, button, input, textarea, [role="button"], iframe')) return;
    // `=== false` on purpose: getSelection() is null in some webviews,
    // and `!undefined` would swallow every click on the row.
    if (window.getSelection()?.isCollapsed === false) return;
    setEditing(true);
  };

  return (
    <>
    <li
      ref={setNodeRef}
      // Padded, not just spaced: the row is a target now, and a hover
      // tint that stops at the text reads as a highlight rather than a row.
      className={cn(
        "group relative flex cursor-pointer items-start gap-3 rounded-md px-2 py-3 transition-colors before:pointer-events-none before:absolute before:inset-x-2 before:top-0 before:h-px before:bg-border first:before:hidden hover:bg-muted/40",
        pendingRowClass(pending?.mark ?? (photosOnly ? "change" : undefined)),
        pending?.mark === "remove" && "opacity-70",
        // Lifted off the list while it travels, on a surface of its own.
        isDragging && "z-10 bg-card shadow-lg ring-1 ring-border before:hidden hover:bg-card"
      )}
      data-pending-row={pending?.mark}
      style={{
        ...(pending ? pendingDelay(index, settling) : undefined),
        // Up and down only: a day is one column.
        transform: CSS.Translate.toString(transform && { ...transform, x: 0 }),
        transition,
      }}
      onClick={openEditor}
    >
      {sortable ? (
        // The icon is the handle. A grip of its own cost every row a column
        // of width on a phone, and stood empty on the days with one item.
        <button
          type="button"
          ref={setActivatorNodeRef}
          {...attributes}
          {...listeners}
          aria-label={`Reorder ${item.title}`}
          title="Drag to reorder"
          className="group/handle relative shrink-0 cursor-grab touch-none rounded-md outline-none focus-visible:ring-2 focus-visible:ring-ring active:cursor-grabbing pointer-coarse:after:absolute pointer-coarse:after:-inset-2"
        >
          <CategoryIcon category={item.category} />
          {/* With a mouse the grip takes the icon's place as the row lights
              up; a finger has no hover, so there it is a mark on the corner. */}
          <span
            aria-hidden
            className="absolute inset-0 grid place-items-center rounded-md bg-muted text-muted-foreground opacity-0 transition-opacity group-focus-visible/handle:opacity-100 pointer-fine:group-hover:opacity-100"
          >
            <GripVertical className="size-4" />
          </span>
          <span
            aria-hidden
            className="absolute -right-1 -bottom-1 hidden size-3.5 place-items-center rounded-full bg-card text-muted-foreground ring-1 ring-border pointer-coarse:grid"
          >
            <GripVertical className="size-2.5" />
          </span>
        </button>
      ) : (
        <CategoryIcon category={item.category} />
      )}
      {/* A grid, not a title row with the price inside it: a priced stay
          prints two lines of figures, and as part of the title's row they
          pushed the category line a whole line away from the title it
          describes. From `sm` the price spans the title and category rows;
          on a phone the title takes the whole width and the price drops
          beside the category line — beside the title, a 150px "$900~$1,150 /
          person × 4" left the name 100px and it read "Return flight Os…". */}
      <div className="grid min-w-0 flex-1 grid-cols-[minmax(0,1fr)_auto] items-baseline gap-x-3 gap-y-0.5">
          {/* The keyboard's way in, since a container cannot be the button. */}
          <button
            type="button"
            onClick={() => setEditing(true)}
            // No hover state of its own: the row already lights up, and a
            // second one on the title reads as a link to somewhere else.
            className="col-span-2 row-start-1 min-w-0 cursor-pointer rounded-sm text-left font-medium outline-none focus-visible:ring-2 focus-visible:ring-ring sm:col-span-1"
          >
            <span
              className={cn(
                "line-clamp-2 break-words",
                moved("title") && "assistant-fresh",
                pending?.mark === "remove" && "line-through decoration-destructive"
              )}
            >
              {item.title}
            </span>
            {item.tentative && (
              <Badge variant="outline" className="ml-2 border-dashed align-middle text-2xs font-normal text-muted-foreground">
                Maybe
              </Badge>
            )}
            {pending && (
              <PendingBadge
                mark={pending.mark}
                // Only its place changes: "Changes" would send the reader
                // looking for an edit that is not there.
                label={pending.fields.length === 1 && pending.fields[0] === "order" ? "Moved" : undefined}
                // A block, not a word in a line: a line keeps its height
                // when the badge in it folds away, and the row jumped by it.
                className="mt-1 flex w-fit"
              />
            )}
            {photosOnly && <PendingBadge mark="change" label={photos.label} className="mt-1 flex w-fit" />}
            {moved("title") && (
              <span className="assistant-was block text-xs font-normal text-muted-foreground line-through">
                {before!.title}
              </span>
            )}
          </button>
          {item.price && cost.maybe && (
            // What it would add, set apart from the prices that count.
            <span className="col-start-2 row-start-2 text-right sm:row-span-2 sm:row-start-1">
              <Mono className="block whitespace-nowrap text-sm text-muted-foreground">
                + {inOwn(cost.maybe.low, cost.maybe.high)}
              </Mono>
              {foreign && (
                <Mono className="block whitespace-nowrap text-2xs text-muted-foreground">
                  ≈ {moneyRange(cost.maybe.low, cost.maybe.high, currency)}
                </Mono>
              )}
              {/* Nobody's share is worked out for something undecided. */}
              {viewer && (
                <Mono className="block whitespace-nowrap text-2xs text-muted-foreground">for everybody</Mono>
              )}
            </span>
          )}
          {item.price && !cost.maybe && (
            <span className="col-start-2 row-start-2 text-right sm:row-span-2 sm:row-start-1">
              {repriced ? (
                // A soft chip in the proposal's own blue, with which way the
                // price went; the solid slab it replaces shouted over the row.
                // A block of text with the arrow in its line, not a flex row: a
                // flex row takes its baseline from the arrow, which sat the
                // rest of the grid row two pixels lower until the chip left.
                <Mono className="assistant-now ml-auto block w-fit whitespace-nowrap rounded-md bg-primary/10 px-1.5 py-0.5 text-sm font-medium text-primary ring-1 ring-inset ring-primary/25 dark:bg-primary/15">
                  {priceWas && mine.high !== priceWas.high && (
                    <>
                      {mine.high < priceWas.high ? (
                        <ArrowDown aria-hidden className="assistant-now-mark mr-1 inline size-3 align-middle text-success" />
                      ) : (
                        <ArrowUp aria-hidden className="assistant-now-mark mr-1 inline size-3 align-middle text-warning" />
                      )}
                      <span className="sr-only">{mine.high < priceWas.high ? "Down to" : "Up to"}</span>
                    </>
                  )}
                  {inOwn(mine.low, mine.high)}
                </Mono>
              ) : (
                <Mono className="block whitespace-nowrap text-sm font-medium">
                  {inOwn(mine.low, mine.high)}
                </Mono>
              )}
              {foreign && (
                <Mono className="block whitespace-nowrap text-2xs text-muted-foreground">
                  ≈ {moneyRange(mine.low, mine.high, currency)}
                </Mono>
              )}
              {priceWas && (
                <Mono className="assistant-was mt-0.5 block whitespace-nowrap text-2xs text-muted-foreground">
                  was <span className="line-through">{inOwn(priceWas.low, priceWas.high)}</span>
                </Mono>
              )}
              {discount && (
                <Mono className="block whitespace-nowrap text-2xs text-success">
                  {discount.percent === null ? "" : `${formatDiscount(discount.percent)} off · `}
                  saves {inOwn(discount.low, discount.high)}
                </Mono>
              )}
              {viewer ? (
                // Their share leads, but the booking price is what you would
                // actually see on the hotel's site, so it stays in view.
                <Mono className="block whitespace-nowrap text-2xs text-muted-foreground">
                  of {inOwn(cost.low, cost.high)}
                </Mono>
              ) : (
                <UnitArithmetic
                  low={cost.unitLow ?? 0}
                  high={cost.unitHigh ?? 0}
                  unit={item.priceUnit}
                  times={cost.times}
                  currency={own}
                />
              )}
            </span>
          )}
        <div className="col-start-1 row-start-2 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-muted-foreground">
          <span className="capitalize">{meta.label}</span>
          {(moved("scheduledOn") || moved("endsOn")) && (
            <span className="assistant-was-inline rounded bg-primary/10 px-1.5 text-primary">
              moved from {before!.scheduledOn ? formatShortDay(before!.scheduledOn) : "no date"}
            </span>
          )}
          {(item.fromCode || item.toCode) && (
            <Mono className="text-2xs font-medium">
              {item.fromCode ?? "?"}
              {/* A double arrow says "and back" faster than the words do. */}
              <span
                className="mx-1"
                role="img"
                aria-label={item.roundTrip ? "round trip to" : "to"}
              >
                {item.roundTrip ? "⇄" : "→"}
              </span>
              {item.toCode ?? "?"}
            </Mono>
          )}
          {item.endsOn && item.scheduledOn && item.endsOn !== item.scheduledOn && (
            <span>
              {item.roundTrip ? "back " : "through "}
              {formatShortDay(item.endsOn)}
            </span>
          )}
          {item.link && (
            <a
              href={item.link}
              target="_blank"
              rel="noopener noreferrer"
              aria-label={`Link for ${item.title} (opens in a new tab)`}
              className="inline-flex items-center gap-1 text-primary hover:underline"
            >
              <ExternalLink aria-hidden className="size-3" /> Link
            </a>
          )}
        </div>
        <div className="col-span-2 flex min-w-0 flex-col gap-0.5 empty:hidden">
        {item.notes && (
          <Text variant="small" className="line-clamp-2">{item.notes}</Text>
        )}
        {item.stops && item.stops.length > 0 && (
          <ItemItinerary stops={item.stops} />
        )}
        {(item.photos.length > 0 || (photos?.removed.length ?? 0) > 0) && (
          <div className="relative -mx-1 flex snap-x gap-2 overflow-x-auto px-1 pb-1 pt-1">
            {item.photos.map((photo, i) => {
              const added = photos?.added.has(photo.id) ?? false;
              return (
                <div
                  key={photo.id}
                  className={cn(
                    "relative aspect-square w-20 shrink-0 snap-start overflow-hidden rounded-md border bg-muted",
                    added && "animate-in zoom-in-90 fade-in border-primary ring-2 ring-primary duration-500"
                  )}
                >
                  <TripPhoto
                    src={photo.url}
                    alt={photo.caption ?? `${item.title} photo ${i + 1}`}
                    sizes="80px"
                  />
                  {added && <PhotoMark mark="add" />}
                </div>
              );
            })}
            {/* Going: still where it was, dimmed, until the proposal is applied. */}
            {photos?.removed.map((photo) => (
              <div
                key={photo.id}
                className="relative aspect-square w-20 shrink-0 snap-start overflow-hidden rounded-md border border-destructive bg-muted ring-2 ring-destructive"
              >
                <span className="absolute inset-0 opacity-40">
                  <TripPhoto src={photo.url} alt={photo.caption ?? `${item.title} photo, being removed`} sizes="80px" />
                </span>
                <PhotoMark mark="remove" />
              </div>
            ))}
          </div>
        )}
        {item.videoUrl && (
          <div className="pt-2">
            <ActivityVideo url={item.videoUrl} title={item.title} />
          </div>
        )}
        </div>
      </div>
    </li>

    {/* In a dialog, not expanded in place. The form is long enough that
        opening it inline pushed every item below it off the screen, and the
        row you were editing left the viewport with them. */}
    <Dialog open={editing} onOpenChange={setEditing}>
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{item.title}</DialogTitle>
          <DialogDescription>
            Change the details, the dates or the price.
          </DialogDescription>
        </DialogHeader>
        <ItemForm
          tripId={tripId}
          item={item}
          defaultDate={item.scheduledOn}
          currency={currency}
          travellers={travellers}
          onDone={() => setEditing(false)}
        />
      </DialogContent>
    </Dialog>
    </>
  );
}
