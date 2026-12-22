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

/** Where a shop is, for its location card. Public details the shop itself publishes. */
export type IntegrationPlace = {
  /** The street address the way people give it in Costa Rica: by landmark. */
  address: string;
  /** Google's Plus Code, which places the door exactly where the shop has no coordinates. */
  plusCode: string;
  /** Local number, dialled with the country code `+506`. */
  phone: string;
};

/**
 * Integrations of the same kind, shown as one entry: "Barbershop", inside
 * which the account picks its shop. Each shop stays its own integration (its
 * key, its row, its sign-in); the group is only how the catalog shows them.
 */
export const INTEGRATION_GROUPS = {
  barbershop: {
    key: "barbershop",
    name: "Barbershop",
    category: "Grooming",
    description: "Book a haircut or beard trim at your barbershop: pick the shop, the day, an open time, confirm.",
  },
} as const satisfies Record<string, { key: string; name: string; category: IntegrationCategory; description: string }>;

export type IntegrationGroupKey = keyof typeof INTEGRATION_GROUPS;
export type IntegrationGroup = (typeof INTEGRATION_GROUPS)[IntegrationGroupKey];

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
  /** The group it is listed under, when it is one shop among others of its kind. */
  group?: IntegrationGroupKey;
  place?: IntegrationPlace;
  /**
   * The business's own logo, from its own site. `mono` marks a black mark on a
   * transparent background, inverted in dark mode so it does not vanish;
   * `wide` a word mark, shown on a wider tile.
   */
  logo?: { src: string; mono?: boolean; wide?: boolean };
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
    group: "barbershop",
    logo: {
      src: "https://irp.cdn-website.com/960115d0/dms3rep/multi/962422938d18-Logo___Negro_Transparente___copia.png",
      mono: true,
      wide: true,
    },
    place: {
      address: "50 m north of Supermercado Vindi, San Joaquín de Flores, Heredia",
      plusCode: "2R5X+G76 San Joaquín de Flores, Heredia, Costa Rica",
      phone: "2265 0337",
    },
  },
  {
    key: "papa-johns-cr",
    name: "Papa John's",
    location: "Costa Rica",
    description: "Order your usual pizzas in one click, delivered to your saved address, paid at the door or by SINPE Móvil.",
    category: "Food",
    website: "https://www.papajohns.cr",
    accountLabel: "Papa John's account",
    logo: { src: "https://www.papajohns.cr/icons/apple-touch-icon.png" },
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

export function getIntegrationGroup(key: string): IntegrationGroup | null {
  return Object.values(INTEGRATION_GROUPS).find((g) => g.key === key) ?? null;
}

/** The shops listed under a group, in the catalog's order. */
export function integrationsInGroup(group: IntegrationGroupKey): IntegrationDefinition[] {
  return INTEGRATIONS.filter((i): i is (typeof INTEGRATIONS)[number] & { group: IntegrationGroupKey } => "group" in i && i.group === group);
}

/** One entry per group, then each integration that belongs to none, in the catalog's order. */
export type CatalogEntry =
  | { type: "group"; group: IntegrationGroup; members: IntegrationDefinition[] }
  | { type: "single"; definition: IntegrationDefinition };

export function catalogEntries(definitions: readonly IntegrationDefinition[] = INTEGRATIONS): CatalogEntry[] {
  const entries: CatalogEntry[] = [];
  for (const definition of definitions) {
    if (!definition.group) {
      entries.push({ type: "single", definition });
      continue;
    }
    const existing = entries.find((e) => e.type === "group" && e.group.key === definition.group);
    if (existing && existing.type === "group") existing.members.push(definition);
    else entries.push({ type: "group", group: INTEGRATION_GROUPS[definition.group], members: [definition] });
  }
  return entries;
}

export function getIntegrationDefinition(key: string): IntegrationDefinition | null {
  return INTEGRATIONS.find((i) => i.key === key) ?? null;
}

/** Name, location, category and description, case- and accent-insensitive. */
export function searchIntegrations(query: string): IntegrationDefinition[] {
  const fold = (s: string): string => s.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();
  const terms = fold(query).split(/\s+/).filter(Boolean);
  return INTEGRATIONS.filter((i) => {
    const group = "group" in i ? INTEGRATION_GROUPS[i.group].name : "";
    const haystack = fold([i.name, i.location, i.category, i.description, group].join(" "));
    return terms.every((t) => haystack.includes(t));
  });
}
