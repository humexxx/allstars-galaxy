import { z } from "zod";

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

export const bookingHoursSchema = z.object({
  key: integrationKeySchema,
  serviceId: providerIdSchema,
  employeeId: providerIdSchema.nullable(),
  day: isoDateSchema,
});
export type BookingHoursData = z.infer<typeof bookingHoursSchema>;

export const bookAppointmentSchema = bookingHoursSchema.extend({
  hour: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Pick a time"),
  comment: z.string().trim().max(300).optional(),
});
export type BookAppointmentData = z.infer<typeof bookAppointmentSchema>;

const foodOrderLineSchema = z.object({
  type: z.enum(["PizzaVariant", "ComplementVariant", "Complement"]),
  id: z.number().int().positive(),
  quantity: z.number().int().min(1).max(10),
});

export const foodOrderSettingsSchema = z.object({
  key: integrationKeySchema,
  addressId: z.number().int().positive().nullable(),
  lines: z.array(foodOrderLineSchema).max(10, "Ten different items at most"),
  payment: z.enum(["cash", "card"]),
});
export type FoodOrderSettingsData = z.infer<typeof foodOrderSettingsSchema>;

export const placeFoodOrderSchema = z.object({
  key: integrationKeySchema,
  /** The total the owner confirmed; the order is refused if the store's price moved. */
  expectedTotal: z.number().nonnegative(),
});
export type PlaceFoodOrderData = z.infer<typeof placeFoodOrderSchema>;
