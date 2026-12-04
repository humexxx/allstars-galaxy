import { foldPlace } from "./places";

type BundleTrip = { id: string; members: { id: string; name: string; email: string | null }[] };

/** Somebody who is on every one of the trips: one person, a different traveller row on each. */
export type SharedTraveller = {
  key: string;
  name: string;
  /** Trip id → who they are on it. */
  memberIds: Record<string, string>;
};

/** The same address is the same person; without one, the same name is. */
const keysOf = (member: { name: string; email: string | null }): string[] => {
  const email = member.email?.trim().toLowerCase();
  const name = foldPlace(member.name);
  return [...(email ? [`e:${email}`] : []), ...(name ? [`n:${name}`] : [])];
};

/**
 * The travellers a link or a message for several trips can be made for:
 * whoever is on all of them. Somebody on only some is left out — their link
 * would open a trip they are not on, whole, with everybody's money in it.
 *
 * A traveller is a row of one trip, so the person is matched across trips by
 * address, or by name where a trip has no address for them.
 */
export function sharedTravellers(trips: BundleTrip[]): SharedTraveller[] {
  const [first, ...rest] = trips;
  if (!first) return [];
  const found: SharedTraveller[] = [];
  for (const member of first.members) {
    const keys = keysOf(member);
    const memberIds: Record<string, string> = { [first.id]: member.id };
    const everywhere = rest.every((trip) => {
      const taken = new Set(found.map((person) => person.memberIds[trip.id]));
      const match =
        // An address is the stronger tie: two Anas on a trip are told apart by it.
        keys.map((key) => trip.members.find((m) => !taken.has(m.id) && keysOf(m).includes(key))).find(Boolean) ?? null;
      if (match) memberIds[trip.id] = match.id;
      return match !== null;
    });
    if (everywhere) found.push({ key: keys[0] ?? member.id, name: member.name, memberIds });
  }
  return found;
}

/** Travellers on some of the trips and not all: named so their absence from the picker is explained. */
export function partialTravellers(trips: BundleTrip[], shared: SharedTraveller[]): string[] {
  const names = new Map<string, string>();
  for (const trip of trips) {
    const everywhere = new Set(shared.map((person) => person.memberIds[trip.id]));
    for (const member of trip.members) {
      if (everywhere.has(member.id)) continue;
      const key = foldPlace(member.name);
      if (key && !names.has(key)) names.set(key, member.name);
    }
  }
  return [...names.values()];
}

/** "Charlotte + Orlando", "Charlotte, Orlando + 2 more". */
export function bundleTitle(titles: string[]): string {
  if (titles.length <= 2) return titles.join(" + ");
  return `${titles.slice(0, 2).join(", ")} + ${titles.length - 2} more`;
}
