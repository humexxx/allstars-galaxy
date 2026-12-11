/**
 * The integrations an account can add. Each entry names who it talks to and
 * how; the service and the booking client read the provider-specific fields.
 * Client-safe: no secrets, only public identifiers.
 */
export type IntegrationCategory = "Grooming" | "Food";

type BeweBooking = {
  kind: "bewe-booking";
  /** The location's id in BEWE (`_idBHAccount`), the one its "Agenda ahora" button opens. */
  centerId: string;
  /** The shop's clock. Hours come back in it and "today" is its today. */
  timeZone: string;
  /** Minutes behind UTC, as the BEWE widget sends `timezoneOffset` (Costa Rica is UTC-6, no DST). */
  timezoneOffset: number;
};

type PapaJohnsOrder = {
  kind: "papajohns-order";
  /** The country site's API, `https://api.<host>/`: Papa John's runs one per country. */
  apiBase: string;
  /** Its AWS Cognito app client, which signs the account in (us-east-1). */
  cognitoClientId: string;
  timeZone: string;
};

export type IntegrationProvider = BeweBooking | PapaJohnsOrder;

export type IntegrationDefinition = {
  key: string;
  name: string;
  location: string;
  description: string;
  category: IntegrationCategory;
  website: string;
  /** What the account signs in with on the provider's side. */
  accountLabel: string;
  provider: IntegrationProvider;
};

export const INTEGRATIONS = [
  {
    key: "mens-barbershop-san-joaquin",
    name: "Men's Barber Shop",
    location: "San Joaquín de Flores",
    description: "Book a haircut or beard trim: pick the day, see the open times, confirm.",
    category: "Grooming",
    website: "https://www.mensbarbershopcr.com/sucursales",
    accountLabel: "BEWE account",
    provider: {
      kind: "bewe-booking",
      centerId: "5ab56f0266b0d65bcd57d652",
      timeZone: "America/Costa_Rica",
      timezoneOffset: 360,
    },
  },
  {
    key: "papa-johns-cr",
    name: "Papa John's",
    location: "Costa Rica",
    description: "Order your usual pizzas in one click, delivered to your saved address, paid in cash at the door.",
    category: "Food",
    website: "https://www.papajohns.cr",
    accountLabel: "Papa John's account",
    provider: {
      kind: "papajohns-order",
      apiBase: "https://api.papajohns.cr",
      cognitoClientId: "6qhatnjrkft514c5kl21mldt0s",
      timeZone: "America/Costa_Rica",
    },
  },
] as const satisfies readonly IntegrationDefinition[];

export type IntegrationKey = (typeof INTEGRATIONS)[number]["key"];

export const INTEGRATION_KEYS = INTEGRATIONS.map((i) => i.key) as [IntegrationKey, ...IntegrationKey[]];

export function getIntegrationDefinition(key: string): IntegrationDefinition | null {
  return INTEGRATIONS.find((i) => i.key === key) ?? null;
}

/** Name, location, category and description, case- and accent-insensitive. */
export function searchIntegrations(query: string): IntegrationDefinition[] {
  const fold = (s: string): string => s.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();
  const terms = fold(query).split(/\s+/).filter(Boolean);
  return INTEGRATIONS.filter((i) => {
    const haystack = fold([i.name, i.location, i.category, i.description].join(" "));
    return terms.every((t) => haystack.includes(t));
  });
}
