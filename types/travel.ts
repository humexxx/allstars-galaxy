import type {
  trips,
  tripContributions,
  tripItems,
  tripPhotos,
  tripShares,
  tripVisits,
  TripMessageSnapshotItem,
} from "@/db/schema";

export type Trip = typeof trips.$inferSelect;
export type TripItem = typeof tripItems.$inferSelect;
export type TripPhoto = typeof tripPhotos.$inferSelect;
export type TripShare = typeof tripShares.$inferSelect;
export type { TripMessageSnapshotItem } from "@/db/schema";

/** The last message copied for one reader of a trip: null is the whole trip. */
export type TripMessageCopy = {
  memberId: string | null;
  copiedAt: string;
  items: TripMessageSnapshotItem[];
};
export type TripContribution = typeof tripContributions.$inferSelect;
export type TripVisit = typeof tripVisits.$inferSelect;

/**
 * The `trip_item_category`, `trip_price_unit` and `trip_photo_source` values,
 * spelled out so the form schemas do not bring `db/schema` and the ORM to the
 * browser. `schemas/enums.test.ts` keeps each the same list as the database's.
 */
export const TRIP_ITEM_CATEGORIES = [
  "lodging",
  "flight",
  "cruise",
  "transport",
  "food",
  "activity",
  "shopping",
  "other",
] as const;
export type TripItemCategory = (typeof TRIP_ITEM_CATEGORIES)[number];

export const TRIP_PRICE_UNITS = ["total", "per_night", "per_person"] as const;
export type TripPriceUnit = (typeof TRIP_PRICE_UNITS)[number];

export const TRIP_PHOTO_SOURCES = ["upload", "url"] as const;

/** A stop on a multi-day activity — one port of a cruise's itinerary. */
export type TripItemStop = {
  id: string;
  itemId: string;
  dayNumber: number;
  stopOn: string | null;
  place: string;
  note: string | null;
};

export type TripItemWithStops = TripItem & {
  stops: TripItemStop[];
  /**
   * Members covering this item. Empty means "however the trip splits".
   *
   * The table has existed since the schema did and nothing ever read it, so
   * every item was divided among everybody — which is wrong the moment two
   * people share a festival ticket the other two are not going to.
   */
  payerIds: string[];
  /**
   * Members this item is FOR. Empty means everybody on the trip.
   *
   * Separate from `payerIds` because the two answer different questions: all
   * four travellers go to the festival and two of them cover the package, and
   * a flight from one city is one traveller's whether or not somebody else
   * paid for it. Filtering read `payerIds` for a while and got both cases
   * wrong.
   */
  attendeeIds: string[];
  /**
   * A traveller's discount on this item, by member id, 0-100. It wins over
   * their trip-wide one, so 0 means full price here.
   */
  discounts?: Record<string, number>;
  /** What the discounts take off this item in all; see `withSavings`. */
  saved?: { low: number; high: number };
  /** Photos attached to this item rather than to the trip's banner. */
  photos: TripPhoto[];
};

export type TripMemberView = {
  id: string;
  name: string;
  email: string | null;
  /** Null means "an equal cut of what the fixed shares leave over". */
  sharePercent: number | null;
  /** Taken off everything this traveller pays, 0-100. */
  discountPercent?: number | null;
};

/** What a trip's card says about its money, in the trip's currency. */
export type TripProgress = {
  low: number;
  high: number;
  paid: number;
};

export type TripWithRelations = Trip & {
  members: TripMemberView[];
  items: TripItemWithStops[];
  photos: TripPhoto[];
  shares: TripShare[];
  contributions: TripContribution[];
};

/**
 * What the planner's month calendar reads: its whole trip, because a bar
 * there opens the item's editor. A share link draws from
 * `SharedCalendarTrip` instead.
 */
export type CalendarTrip = Pick<
  TripWithRelations,
  "id" | "startDate" | "endDate" | "currency" | "items" | "members"
>;

// Aggregated view returned by the public share lookup. Carries only what the
// public renderer needs — never expose the full share token list of a trip,
// just the share that was actually used.
/**
 * What a link scoped to one traveller shows: their money, and nobody else's.
 *
 * The split is worked out on the server so the browser never receives the
 * other travellers' names, percentages or balances — scoping a link would be
 * pointless if the data it hides still arrived in the payload. What each item
 * costs this traveller rides on the item, as `PublicTripItem.cost`.
 */
export type PublicTripScope = {
  memberName: string;
  owedLow: number;
  owedHigh: number;
  /** What they have handed over so far. */
  paid: number;
};

/**
 * An item as a public link may see it: what the page draws, and nothing else.
 *
 * Built field by field in the service, never spread from the row. The member
 * lists are raw `trip_members` UUIDs, and the raw prices say more than either
 * kind of link may: one without prices shows no money at all, and one made
 * for a single traveller shows what that traveller owes — never what the item
 * costs, which is everybody else's share as well.
 */
export type PublicTripItem = Pick<
  TripItemWithStops,
  | "id"
  | "title"
  | "category"
  | "link"
  | "videoUrl"
  | "fromCode"
  | "toCode"
  | "roundTrip"
  | "tentative"
  | "scheduledOn"
  | "endsOn"
  | "stops"
  | "photos"
> & {
  /**
   * What the item costs whoever holds the link: the item itself, or the
   * scoped traveller's share of it. Null when the link hides money or nobody
   * has priced the item.
   */
  cost: { low: number; high: number } | null;
  /**
   * How a whole-trip figure was reached, for the line the planner prints
   * under it: "$120 / night × 3", or a bare "/ night" when the unit applies
   * once. Null on a plain total, on a scoped link — whose figure is a share,
   * not a fare — and wherever there is no figure. `times` counts nights, or
   * the travellers a fare is for; it never says who they are.
   */
  rate: {
    low: number;
    high: number;
    unit: Exclude<TripPriceUnit, "total">;
    times: number;
  } | null;
  /** Hidden along with the money. */
  notes: string | null;
};

/**
 * The month as a share link draws it: the dates, the names and the figure on
 * each bar. These are a client component's props on a page anybody holding
 * the link can open, so nothing rides along that the calendar does not draw.
 */
export type SharedCalendarTrip = Pick<Trip, "startDate" | "endDate" | "currency"> & {
  items: Pick<
    PublicTripItem,
    "id" | "title" | "category" | "scheduledOn" | "endsOn" | "cost"
  >[];
};

export type PublicTripView = {
  trip: Trip;
  /** With stops: a cruise's ports are half of what its row says. */
  items: PublicTripItem[];
  photos: TripPhoto[];
  share: TripShare;
  /**
   * Null when the link covers the whole trip, and on any link that hides
   * money — the scope is one traveller's bill, so without prices there is
   * nothing in it to show.
   */
  scope: PublicTripScope | null;
};

/** One link for several trips, as its owner manages it. */
export type TripShareBundle = {
  token: string;
  createdAt: Date;
  /** The soonest any of its links runs out; null when none does. */
  expiresAt: Date | null;
  inviteeEmail: string | null;
  /** The traveller it was made for; null when it shows each trip whole. */
  memberName: string | null;
  trips: { tripId: string; title: string }[];
};

/** A trip on the page a several-trips link opens: its card, and the reader's bill when the link carries one. */
export type PublicBundleTrip = Pick<
  Trip,
  "title" | "destination" | "startDate" | "endDate" | "coverPhotoUrl" | "color" | "currency"
> & {
  /** The trip's own link, which the card opens. */
  token: string;
  scope: PublicTripScope | null;
};

export type PublicTripBundle = {
  /** Who every link in it was made for, when they are one person. */
  memberName: string | null;
  inviteeEmail: string | null;
  trips: PublicBundleTrip[];
};

export type DashboardTravelTripState = "in_progress" | "upcoming" | "past";

export type DashboardTravelFeaturedTrip = Trip & {
  state: DashboardTravelTripState;
  itemCount: number;
  travellers: number;
  /** The next dated entry of the itinerary; null with none, or once the trip is over. */
  next: { title: string; category: TripItemCategory; on: string } | null;
};

export type DashboardTravelSummary = {
  totalTrips: number;
  upcomingCount: number;
  inProgressCount: number;
  /** In progress first, then upcoming, then the latest past trip; at most two. */
  featured: DashboardTravelFeaturedTrip[];
};

export type TravelMapTripState = "past" | "current" | "upcoming";

/** A trip as the map's tooltip tells it: when, where, and the first things on its itinerary. */
export type TravelMapTrip = {
  id: string;
  title: string;
  startDate: string;
  endDate: string | null;
  state: TravelMapTripState;
  color: string;
  /** ISO 3166-2 codes of the states / provinces it touches. */
  regions: string[];
  /** The itinerary's first entries, in order. */
  highlights: Array<{ title: string; category: TripItemCategory; on: string | null }>;
  /** How many entries the itinerary has beyond `highlights`. */
  more: number;
};

/** Where the map puts a place somebody wrote: its country, and its state or province when the text says. */
/** One area a place falls in, by the codes the map's shapes carry: ISO alpha-2, and ISO 3166-2 when known. */
export type VisitArea = { country: string; region: string | null };

export type VisitPlace = { country: string; countryName: string; regionName: string | null };

/** A place logged as visited, outside any trip: where, and when if it was said. */
export type TravelMapVisit = {
  id: string;
  /** As the user wrote it. */
  place: string;
  startedOn: string | null;
  endedOn: string | null;
  note: string | null;
};

/**
 * A country or a region with the trips that touch it, earliest first, and the
 * visits logged there. `visitIds` is absent where there are none.
 */
export type TravelMapArea = { name: string; tripIds: string[]; visitIds?: string[] };

/**
 * The trips laid on a map. Places are read from what a trip already says —
 * its destination line, its cruises' stops, where its flights land — so
 * `unplaced` lists what it names that could not be found.
 */
export type TravelMap = {
  trips: Record<string, TravelMapTrip>;
  /** Logged visits by id; absent when there are none. */
  visits?: Record<string, TravelMapVisit>;
  /** By ISO 3166-1 alpha-2 code. */
  countries: Record<string, TravelMapArea>;
  /** By ISO 3166-2 code. */
  regions: Record<string, TravelMapArea>;
  unplaced: Array<{ tripId: string; title: string; text: string }>;
};
