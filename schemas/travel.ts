import { z } from "zod";
import { EXPIRY_IN_PAST } from "@/lib/travel/share-expiry";
import { embeddedVideo } from "@/lib/travel/video";
import { TRIP_ITEM_CATEGORIES, TRIP_PHOTO_SOURCES, TRIP_PRICE_UNITS } from "@/types/travel";
import { colorSchema, idSchema, isoDateSchema, moneySchema, httpUrlSchema } from "@/schemas/common";

/** ISO 4217 currency code, 3 uppercase letters. */
export const currencyCodeSchema = z
  .string()
  .regex(/^[A-Z]{3}$/, "Must be a 3-letter currency code (e.g. USD)");

/**
 * A price or a payment in another currency than the trip's: the currency, and
 * what one unit of it is worth in the trip's. Both or neither — a currency
 * with no rate cannot be added to anything. Left out, the figure is in the
 * trip's own currency.
 */
const exchangeRateSchema = z
  .string()
  .trim()
  .regex(/^\d{1,9}(\.\d{1,8})?$/, "Enter a rate like 1.17")
  .refine((v) => parseFloat(v) > 0, "A rate has to be more than zero");
const foreignMoney = {
  currency: currencyCodeSchema.nullable().optional(),
  exchangeRate: exchangeRateSchema.nullable().optional(),
};


export const tripItemCategorySchema = z.enum(TRIP_ITEM_CATEGORIES);

export const tripPriceUnitSchema = z.enum(TRIP_PRICE_UNITS);

export const tripPhotoSourceSchema = z.enum(TRIP_PHOTO_SOURCES);

// ---------- trips ----------

const tripFields = {
  // A sentence, because the trip form prints it under the field.
  title: z.string().trim().min(1, "Give the trip a name").max(120),
  destination: z.string().max(200).optional().nullable(),
  description: z.string().max(2000).optional().nullable(),
  startDate: isoDateSchema,
  endDate: isoDateSchema.nullable().optional(),
  coverPhotoUrl: httpUrlSchema.nullable().optional(),
  currency: currencyCodeSchema.default("USD"),
  color: colorSchema.default("var(--chart-1)"),
};

function endsAfterItStarts(
  val: { startDate: string; endDate?: string | null },
  ctx: z.RefinementCtx
): void {
  if (val.endDate && val.endDate < val.startDate) {
    ctx.addIssue({
      code: "custom",
      path: ["endDate"],
      message: "End date must be on or after start date",
    });
  }
}

export const createTripSchema = z.object(tripFields).superRefine(endsAfterItStarts);

export const updateTripSchema = z
  .object({ id: idSchema, ...tripFields })
  .superRefine(endsAfterItStarts);

// ---------- trip items ----------

/** 0-100, to the six decimals the column keeps. */
const percentSchema = z.coerce
  .number()
  .min(0, "A discount cannot be below 0%")
  .max(100, "A discount cannot be above 100%")
  .transform((n) => Math.round(n * 1e6) / 1e6);

export const tripItemBaseSchema = z.object({
  /** Members covering this item. Empty (or absent) = the trip's own split. */
  payerIds: z.array(idSchema).max(200).optional(),
  /** Members this item is for. Empty (or absent) = everybody on the trip. */
  attendeeIds: z.array(idSchema).max(200).optional(),
  /**
   * Discounts on this item, one per traveller. Absent leaves the stored ones
   * alone (the calendar and the assistant save items without knowing them);
   * an empty list clears them.
   */
  discounts: z.array(z.object({ memberId: idSchema, percent: percentSchema })).max(50).optional(),
  title: z.string().min(1).max(200),
  category: tripItemCategorySchema.default("activity"),
  link: httpUrlSchema.nullable().optional(),
  // Validated as a link we can actually embed, not just any URL: the field
  // renders a player, so an unsupported address would save fine and then
  // silently show nothing.
  videoUrl: z
    .string()
    .trim()
    .max(2000)
    .nullable()
    .optional()
    .refine((v) => !v || embeddedVideo(v) !== null, {
      message: "Paste a YouTube or Instagram link",
    }),
  fromCode: z.string().trim().max(60).nullable().optional(),
  toCode: z.string().trim().max(60).nullable().optional(),
  roundTrip: z.boolean().optional(),
  tentative: z.boolean().optional(),
  price: moneySchema.nullable().optional(),
  priceMax: moneySchema.nullable().optional(),
  priceUnit: tripPriceUnitSchema.optional(),
  ...foreignMoney,
  scheduledOn: isoDateSchema.nullable().optional(),
  endsOn: isoDateSchema.nullable().optional(),
  notes: z.string().max(2000).nullable().optional(),
  sortOrder: z.number().optional(),
});

/**
 * A range stored backwards is not a typo the UI can absorb.
 *
 * The calendar derives a bar's width from `endsOn - scheduledOn`, so a
 * reversed range computes a negative span: the bar loses its column class
 * entirely and its lane is recorded as ending before it starts, which packs
 * the next run on top of it. Written once and applied to both the create and
 * the update schema — it lived only on the create one, which was itself never
 * imported, so nothing was checking either path.
 */
const endsAfterStart = (
  val: { scheduledOn?: string | null; endsOn?: string | null },
  ctx: z.RefinementCtx
) => {
  if (val.endsOn && val.scheduledOn && val.endsOn < val.scheduledOn) {
    ctx.addIssue({
      code: "custom",
      path: ["endsOn"],
      message: "End day must be on or after the start day",
    });
  }
};

export const tripItemSchema = tripItemBaseSchema.superRefine(endsAfterStart);

export const updateTripItemSchema = tripItemBaseSchema
  .extend({ id: idSchema })
  .superRefine(endsAfterStart);

/**
 * Moving an item on the calendar sends only what moved.
 *
 * Not the whole item: the calendar renders from a snapshot, and echoing every
 * field back would overwrite a title or a price edited elsewhere since that
 * snapshot was taken with whatever the browser still believed.
 */
export const moveTripItemSchema = z
  .object({
    id: idSchema,
    scheduledOn: isoDateSchema,
    endsOn: isoDateSchema.nullable().optional(),
  })
  .superRefine(endsAfterStart);

/**
 * One day's items in the order they should read. Only the ids: the order is
 * the whole message, and the day is whichever one they already sit on.
 */
export const reorderTripItemsSchema = z.object({
  itemIds: z
    .array(idSchema)
    .min(1)
    .max(200)
    .refine((ids) => new Set(ids).size === ids.length, "An item is listed twice"),
});

// ---------- photos ----------

/** A path the browser's own upload produced: `<user id>/<folder>/<file>`. */
export const uploadedPathSchema = z
  .string()
  .max(500)
  .regex(/^[0-9a-f-]{36}\/[\w-]+\/[\w.-]+$/, "Not an uploaded file's path");

export const tripPhotoSchema = z.object({
  /**
   * Attaches the photo to one item; without it, the photo takes turns on
   * the trip's banner.
   *
   * The column has existed since the table did; nothing ever sent it, so
   * every photo landed on the trip whatever it was of.
   */
  itemId: idSchema.nullable().optional(),
  url: httpUrlSchema,
  storagePath: uploadedPathSchema.nullable().optional(),
  source: tripPhotoSourceSchema.default("url"),
  caption: z.string().max(500).nullable().optional(),
  sortOrder: z.number().optional(),
});

// ---------- shares ----------

/**
 * When a link stops working, or null for never (until it is revoked).
 *
 * Never in the past: a link born expired is a dead link the owner did not
 * mean to hand out. An instant carries no zone, so comparing it with the
 * server's clock is safe; the reader's day only matters where the panel turns
 * a day into an instant.
 */
const shareExpirySchema = z.coerce
  .date()
  .refine((d) => d.getTime() > Date.now(), EXPIRY_IN_PAST)
  .nullable();

export const createTripShareSchema = z.object({
  inviteeEmail: z.email().max(200).nullable().optional(),
  // Null or absent: the link is valid until revoked.
  expiresAt: shareExpirySchema.optional(),
  // Scopes the link to one traveller. The service still checks the member
  // belongs to this trip — a foreign key alone would happily accept a member
  // id borrowed from somebody else's trip.
  memberId: idSchema.nullable().optional(),
  // A scoped link is pointless with the money hidden, so the caller says
  // outright what the recipient may see rather than inheriting a default that
  // contradicts the reason for the link.
  showPrices: z.boolean().optional(),
});

/** Whose itinerary message was just copied: null is the whole trip's. */
export const recordTripMessageCopySchema = z.object({
  tripId: idSchema,
  memberId: idSchema.nullable(),
});
export type RecordTripMessageCopyData = z.infer<typeof recordTripMessageCopySchema>;

/**
 * A new lifetime for an existing link, and nothing else about it.
 *
 * `expiresAt` is required: this exists only to set it, and an absent value
 * would have to mean either "never" or "leave it", which are opposites.
 */
export const updateTripShareExpirySchema = z.object({
  shareId: idSchema,
  expiresAt: shareExpirySchema,
});

/** The most trips one link opens: a message with more is not one anybody reads. */
export const MAX_BUNDLE_TRIPS = 8;

/**
 * One link for several trips: a share per trip, made together. Each names its
 * trip and, when the link is for one traveller, who they are on THAT trip — a
 * traveller is a row of a trip, so the same person is a different id on each.
 */
export const createTripShareBundleSchema = z.object({
  trips: z
    .array(z.object({ tripId: idSchema, memberId: idSchema.nullable() }))
    .min(2, "Pick at least two trips")
    .max(MAX_BUNDLE_TRIPS, `Pick up to ${MAX_BUNDLE_TRIPS} trips`)
    .refine((list) => new Set(list.map((t) => t.tripId)).size === list.length, "A trip is listed twice"),
  inviteeEmail: z.email().max(200).nullable().optional(),
  /** As on a single link: what a traveller's link may show. Unset is their bill. */
  showPrices: z.boolean().optional(),
  expiresAt: shareExpirySchema.optional(),
});

/** What `generateShareToken` writes: 24 random bytes as base64url. */
export const shareTokenSchema = z.string().regex(/^[A-Za-z0-9_-]{32}$/);

export const tripIdsSchema = z.array(idSchema).min(1).max(MAX_BUNDLE_TRIPS);

// ---------- contributions ----------

export const tripContributionSchema = z.object({
  memberId: idSchema,
  amount: moneySchema
    .refine((v) => parseFloat(v) > 0, "A payment of nothing is not a payment"),
  ...foreignMoney,
  note: z.string().max(500).nullable().optional(),
  // Day, not timestamp: nobody remembers the hour they sent a transfer, and
  // storing one invites a timezone bug for no gain.
  paidOn: isoDateSchema.nullable().optional(),
});

/**
 * Editing a payment cannot move it to a different person.
 *
 * Reassigning would silently rewrite two balances at once — the one it left
 * and the one it landed on. Delete it and log it again, where both changes are
 * visible as what they are.
 */
export const updateTripContributionSchema = tripContributionSchema
  .omit({ memberId: true })
  .extend({ id: idSchema });

// `…Data` is what a schema produces (what services take). `…Input` exists only
// where a default or coercion makes the accepted shape looser than that — it
// is what the matching action takes, so a caller need not restate a default.
export type CreateTripData = z.infer<typeof createTripSchema>;
export type CreateTripInput = z.input<typeof createTripSchema>;
export type UpdateTripData = z.infer<typeof updateTripSchema>;
export type UpdateTripInput = z.input<typeof updateTripSchema>;
export type TripItemData = z.infer<typeof tripItemSchema>;
export type TripItemInput = z.input<typeof tripItemSchema>;
export type UpdateTripItemData = z.infer<typeof updateTripItemSchema>;
export type UpdateTripItemInput = z.input<typeof updateTripItemSchema>;
export type MoveTripItemData = z.infer<typeof moveTripItemSchema>;
export type ReorderTripItemsData = z.infer<typeof reorderTripItemsSchema>;
export type TripPhotoData = z.infer<typeof tripPhotoSchema>;
export type TripPhotoInput = z.input<typeof tripPhotoSchema>;
export type CreateTripShareData = z.infer<typeof createTripShareSchema>;
export type CreateTripShareInput = z.input<typeof createTripShareSchema>;
export type CreateTripShareBundleData = z.infer<typeof createTripShareBundleSchema>;
export type CreateTripShareBundleInput = z.input<typeof createTripShareBundleSchema>;
export type UpdateTripShareExpiryData = z.infer<typeof updateTripShareExpirySchema>;
export type UpdateTripShareExpiryInput = z.input<typeof updateTripShareExpirySchema>;
export type TripContributionData = z.infer<typeof tripContributionSchema>;
export type UpdateTripContributionData = z.infer<typeof updateTripContributionSchema>;

/** Deleting a row that belongs to a trip: both ids, checked together. */
export const tripChildIdsSchema = z.object({ tripId: idSchema, childId: idSchema });
export type TripChildIdsData = z.infer<typeof tripChildIdsSchema>;

/**
 * An airport search. Bounded because the action is callable by anyone and
 * each query is scanned against ~7,900 rows; under two characters matches
 * too much to be useful.
 */
export const airportQuerySchema = z.string().trim().min(2).max(64);

/**
 * A cruise's stops, saved as a whole list rather than row by row.
 *
 * An itinerary is edited as one thing — you paste the operator's schedule and
 * fix a line — so a per-row API would mean a request per port and a half-saved
 * itinerary whenever one failed.
 */
export const setItemStopsSchema = z.object({
  itemId: idSchema,
  stops: z
    .array(
      z.object({
        dayNumber: z.coerce.number().int().min(1).max(365),
        stopOn: isoDateSchema.nullable().optional(),
        place: z.string().trim().min(1, "A stop needs a place").max(200),
        note: z.string().trim().max(200).nullable().optional(),
      })
    )
    .max(365)
    .refine(
      (rows) => new Set(rows.map((r) => r.dayNumber)).size === rows.length,
      { message: "Two stops cannot share a day number" }
    ),
});

export type SetItemStopsData = z.infer<typeof setItemStopsSchema>;

/**
 * The traveller list, saved whole.
 *
 * `email` is optional and, for now, informational — nothing is sent. A member
 * is not a user account: most travelling companions never sign in, and
 * requiring one would make the common case impossible.
 */
export const setTripMembersSchema = z.object({
  members: z
    .array(
      z.object({
        id: idSchema.optional(),
        name: z.string().trim().min(1, "A traveller needs a name").max(120),
        email: z.string().trim().email("That is not an email").max(200).nullable().optional(),
        sharePercent: z.coerce.number().min(0).max(100).nullable().optional(),
        /** Absent leaves the stored discount alone; null clears it. */
        discountPercent: percentSchema.nullable().optional(),
      })
    )
    .max(50)
    .refine(
      (rows) => {
        const fixed = rows.filter((r) => r.sharePercent !== null && r.sharePercent !== undefined);
        const total = fixed.reduce((sum, r) => sum + (r.sharePercent ?? 0), 0);
        // Fixed shares may total less than 100 — the rest is split equally —
        // but more than 100 has no meaning and would silently zero everyone else.
        return total <= 100.001;
      },
      { message: "Fixed shares cannot add up to more than 100%" }
    ),
});

export type SetTripMembersData = z.infer<typeof setTripMembersSchema>;

/**
 * A place the user has been, logged for the map. Only the place is needed;
 * the days are for whoever remembers them, and an end needs a start.
 */
export const visitPlaceSchema = z.string().trim().min(2, "Say where you went").max(120, "Keep it under 120 characters");

export const logVisitSchema = z
  .object({
    place: visitPlaceSchema,
    startedOn: isoDateSchema.nullable().default(null),
    endedOn: isoDateSchema.nullable().default(null),
    note: z
      .string()
      .trim()
      .max(280, "Keep it under 280 characters")
      .transform((v) => v || null)
      .nullable()
      .default(null),
  })
  .refine((v) => !v.endedOn || Boolean(v.startedOn), { path: ["startedOn"], message: "Say when it started too" })
  .refine((v) => !v.endedOn || !v.startedOn || v.endedOn >= v.startedOn, {
    path: ["endedOn"],
    message: "It cannot end before it starts",
  });
export type LogVisitInput = z.input<typeof logVisitSchema>;
export type LogVisitData = z.infer<typeof logVisitSchema>;
