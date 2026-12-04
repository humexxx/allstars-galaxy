import { foldPlace } from "./places";

type BundleTrip = { id: string; members: { id: string; name: string; email: string | null }[] };

/** Somebody who is on every one of the trips: one person, a different traveller row on each. */
export type SharedTraveller = {
  key: string;
  name: string;
  /** Trip id → who they are on it. */
  memberIds: Record<string, string>;
};

type Traveller = BundleTrip["members"][number];

const emailOf = (member: Traveller): string => member.email?.trim().toLowerCase() ?? "";

/** By name only where one of the two has no address: two Anas with different addresses are two people. */
const sameByName = (a: Traveller, b: Traveller): boolean =>
  !(emailOf(a) && emailOf(b)) && foldPlace(a.name) !== "" && foldPlace(a.name) === foldPlace(b.name);

/**
 * The travellers a link or a message for several trips can be made for:
 * whoever is on all of them. Somebody on only some is left out — their link
 * would open a trip they are not on, whole, with everybody's money in it.
 *
 * A traveller is a row of one trip, so the person is matched across trips by
 * address, or by name where a trip has no address for them. Those with an
 * address are matched first, so a nameless-address namesake cannot take the
 * row that is theirs.
 */
export function sharedTravellers(trips: BundleTrip[]): SharedTraveller[] {
  const [first, ...rest] = trips;
  if (!first) return [];
  const found = new Map<string, SharedTraveller>();
  const taken = new Set<string>();
  const inOrder = [...first.members].sort((a, b) => Number(Boolean(emailOf(b))) - Number(Boolean(emailOf(a))));
  for (const member of inOrder) {
    const email = emailOf(member);
    const memberIds: Record<string, string> = { [first.id]: member.id };
    for (const trip of rest) {
      const free = trip.members.filter((m) => !taken.has(m.id));
      const match = (email && free.find((m) => emailOf(m) === email)) || free.find((m) => sameByName(member, m));
      if (!match) break;
      memberIds[trip.id] = match.id;
    }
    if (Object.keys(memberIds).length !== trips.length) continue;
    for (const id of Object.values(memberIds)) taken.add(id);
    found.set(member.id, { key: email ? `e:${email}` : `n:${foldPlace(member.name)}` || member.id, name: member.name, memberIds });
  }
  // As the first trip lists them.
  return first.members.flatMap((member) => found.get(member.id) ?? []);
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
