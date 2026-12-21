import { z } from "zod";

import { SINPE_ID_KINDS, SINPE_ID_LABEL, formatSinpeId } from "@/lib/integrations/sinpe";

import { INTEGRATION_KEYS } from "@/lib/integrations/catalog";
import { isoDateSchema } from "@/schemas/common";

export const integrationKeySchema = z.enum(INTEGRATION_KEYS);
export type IntegrationKeyData = z.infer<typeof integrationKeySchema>;

/** An id on the provider's side (BEWE uses 24-hex Mongo ids). */
const providerIdSchema = z.string().regex(/^[a-f0-9]{24}$/i, "Unknown option");

export const connectIntegrationSchema = z.object({
  key: integrationKeySchema,
  email: z.email("Enter the email you book with").max(320),
  password: z.string().min(1, "Enter your password").max(200),
});
export type ConnectIntegrationData = z.infer<typeof connectIntegrationSchema>;

/** A provider that signs in with a code sent to the account's email, not a password. */
export const requestIntegrationCodeSchema = z.object({
  key: integrationKeySchema,
  email: z.email("Enter the email of your account").max(320),
});
export type RequestIntegrationCodeData = z.infer<typeof requestIntegrationCodeSchema>;

export const confirmIntegrationCodeSchema = z.object({
  key: integrationKeySchema,
  code: z
    .string()
    .transform((v) => v.replace(/\s+/g, ""))
    .pipe(z.string().regex(/^[A-Za-z0-9]{4,10}$/, "Enter the code from the email")),
  /** What `requestIntegrationCode` handed back, sealed: opaque to the browser. */
  challenge: z.string().min(1).max(8000),
});
export type ConfirmIntegrationCodeInput = z.input<typeof confirmIntegrationCodeSchema>;
export type ConfirmIntegrationCodeData = z.infer<typeof confirmIntegrationCodeSchema>;

export const bookingHoursSchema = z.object({
  key: integrationKeySchema,
  serviceId: providerIdSchema,
  employeeId: providerIdSchema.nullable(),
  day: isoDateSchema,
});
export type BookingHoursData = z.infer<typeof bookingHoursSchema>;

export const bookingDaySchema = bookingHoursSchema.omit({ employeeId: true });
export type BookingDayData = z.infer<typeof bookingDaySchema>;

const slotHourSchema = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Pick a time");

export const bookAppointmentSchema = bookingHoursSchema.extend({
  hour: slotHourSchema,
  comment: z.string().trim().max(300).optional(),
});
export type BookAppointmentData = z.infer<typeof bookAppointmentSchema>;

/** A remembered booking, as stored in the integration's settings. */
export const upcomingAppointmentSchema = z.object({
  bookingId: z.string().nullable(),
  serviceName: z.string(),
  employeeName: z.string().nullable(),
  day: isoDateSchema,
  hour: slotHourSchema,
  price: z.number(),
  taskId: z.string().nullable(),
});

export type UpcomingAppointmentData = z.infer<typeof upcomingAppointmentSchema>;

export const forgetAppointmentSchema = z.object({
  key: integrationKeySchema,
  day: isoDateSchema,
  hour: slotHourSchema,
});
export type ForgetAppointmentData = z.infer<typeof forgetAppointmentSchema>;

const foodOrderLineSchema = z.object({
  type: z.enum(["PizzaVariant", "ComplementVariant", "Complement"]),
  id: z.number().int().positive(),
  quantity: z.number().int().min(1).max(10),
});

const foodOrderShape = {
  addressId: z.number().int().positive().nullable(),
  lines: z.array(foodOrderLineSchema).max(10, "Ten different items at most"),
  payment: z.enum(["cash", "card", "sinpe"]),
};

export const foodOrderSettingsSchema = z.object({ key: integrationKeySchema, ...foodOrderShape });

/** How many orders an account may keep as favourites. */
export const MAX_FOOD_FAVORITES = 8;

export const saveFoodFavoriteSchema = z.object({
  key: integrationKeySchema,
  name: z.string().trim().min(1, "Name it").max(40, "Forty characters at most"),
  lines: foodOrderShape.lines.min(1, "Add at least one item"),
});
export type SaveFoodFavoriteData = z.infer<typeof saveFoodFavoriteSchema>;

export const removeFoodFavoriteSchema = z.object({
  key: integrationKeySchema,
  id: z.string().min(1).max(64),
});
export type RemoveFoodFavoriteData = z.infer<typeof removeFoodFavoriteSchema>;
export type FoodOrderSettingsData = z.infer<typeof foodOrderSettingsSchema>;

/** A one-off order: the usual one changed for this time only, never saved. */
const oneOffOrderSchema = z.object(foodOrderShape).extend({
  lines: foodOrderShape.lines.min(1, "Add at least one item"),
});

export const quoteFoodOrderSchema = z.object({
  key: integrationKeySchema,
  order: oneOffOrderSchema.optional(),
});
export type QuoteFoodOrderData = z.infer<typeof quoteFoodOrderSchema>;

/** The ID a SINPE transfer was made with, written the way Papa John's matches it. Never stored. */
export const sinpeIdSchema = z
  .object({ kind: z.enum(SINPE_ID_KINDS), number: z.string().max(20) })
  .transform((v, ctx) => {
    const number = formatSinpeId(v.kind, v.number);
    if (number === null) {
      ctx.addIssue({ code: "custom", path: ["number"], message: `That is not a valid ${SINPE_ID_LABEL[v.kind]} number` });
      return z.NEVER;
    }
    return { kind: v.kind, number };
  });

export const placeFoodOrderSchema = quoteFoodOrderSchema.extend({
  /** The total the owner confirmed; the order is refused if the store's price moved. */
  expectedTotal: z.number().positive(),
  /** Only for SINPE Móvil: the ID the transfer was made with. */
  sinpeId: sinpeIdSchema.optional(),
});
export type PlaceFoodOrderInput = z.input<typeof placeFoodOrderSchema>;
export type PlaceFoodOrderData = z.infer<typeof placeFoodOrderSchema>;
