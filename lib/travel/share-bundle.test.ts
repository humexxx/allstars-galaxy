import { describe, expect, it } from "vitest";

import { bundleTitle, partialTravellers, sharedTravellers } from "./share-bundle";

const trip = (id: string, members: [id: string, name: string, email?: string][]) => ({
  id,
  members: members.map(([mid, name, email]) => ({ id: mid, name, email: email ?? null })),
});

describe("sharedTravellers", () => {
  it("finds the person on every trip by address, however each trip writes the name", () => {
    const people = sharedTravellers([
      trip("a", [["a1", "Bruno", "bruno@example.com"], ["a2", "Ana"]]),
      trip("b", [["b1", "Ana"], ["b2", "Bruno Díaz", "Bruno@Example.com"], ["b3", "Carla"]]),
    ]);
    expect(people).toEqual([
      { key: "e:bruno@example.com", name: "Bruno", memberIds: { a: "a1", b: "b2" } },
      { key: "n:ana", name: "Ana", memberIds: { a: "a2", b: "b1" } },
    ]);
  });

  it("matches a name without regard to accents or case", () => {
    const [person] = sharedTravellers([trip("a", [["a1", "José"]]), trip("b", [["b1", "jose"]])]);
    expect(person.memberIds).toEqual({ a: "a1", b: "b1" });
  });

  it("leaves out whoever is missing from one of the trips", () => {
    const trips = [
      trip("a", [["a1", "Bruno"], ["a2", "Dani"]]),
      trip("b", [["b1", "Bruno"]]),
      trip("c", [["c1", "Bruno"], ["c2", "Dani"]]),
    ];
    const people = sharedTravellers(trips);
    expect(people.map((p) => p.name)).toEqual(["Bruno"]);
    expect(partialTravellers(trips, people)).toEqual(["Dani"]);
  });

  it("never gives two people the same traveller of a trip", () => {
    const people = sharedTravellers([
      trip("a", [["a1", "Ana"], ["a2", "Ana"]]),
      trip("b", [["b1", "Ana"]]),
    ]);
    expect(people).toHaveLength(1);
  });

  it("has nobody to offer for no trips", () => {
    expect(sharedTravellers([])).toEqual([]);
  });
});

describe("bundleTitle", () => {
  it("joins two and counts the rest", () => {
    expect(bundleTitle(["Charlotte", "Orlando"])).toBe("Charlotte + Orlando");
    expect(bundleTitle(["A", "B", "C", "D"])).toBe("A, B + 2 more");
  });
});

describe("sharedTravellers with namesakes", () => {
  it("does not take two people with different addresses for one because they share a name", () => {
    const people = sharedTravellers([
      { id: "a", members: [{ id: "a1", name: "Ana", email: "ana@x.com" }] },
      { id: "b", members: [{ id: "b1", name: "Ana", email: "other@y.com" }] },
    ]);
    expect(people).toEqual([]);
  });

  it("gives the row with the address to whoever has that address, whatever the order", () => {
    const people = sharedTravellers([
      { id: "a", members: [{ id: "a1", name: "Ana", email: null }, { id: "a2", name: "Ana", email: "ana@x.com" }] },
      { id: "b", members: [{ id: "b1", name: "Ana", email: "ana@x.com" }] },
    ]);
    expect(people.map((p) => p.memberIds)).toEqual([{ a: "a2", b: "b1" }]);
  });
});
