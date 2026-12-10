import { describe, expect, it } from "vitest";

import type { DrawState, F1SessionResult } from "@/types/sports";

import { raceViewFrom, raceViews, tournamentViewFrom } from "./arena-detail";

const session = (kind: F1SessionResult["kind"]): F1SessionResult => ({ kind, rows: [] }) as unknown as F1SessionResult;

describe("raceViews", () => {
  it("is the overview alone before anything has run", () => {
    expect(raceViews({ status: "upcoming" }, [])).toEqual(["overview"]);
  });

  it("adds the sessions as they come in", () => {
    expect(raceViews({ status: "live" }, [session("fp1")])).toEqual(["overview", "sessions"]);
  });

  it("reads a finished race as its classification, not as one more session", () => {
    expect(raceViews({ status: "completed" }, [session("race")])).toEqual(["overview", "classification"]);
    expect(raceViews({ status: "completed" }, [session("qualifying"), session("race")])).toEqual([
      "overview",
      "sessions",
      "classification",
    ]);
  });

  it("falls back to the overview for a section the race does not have", () => {
    expect(raceViewFrom("classification", ["overview"])).toBe("overview");
    expect(raceViewFrom("sessions", ["overview", "sessions"])).toBe("sessions");
  });
});

describe("tournamentViewFrom", () => {
  const pending: DrawState = { status: "pending" };

  it("opens on the overview while there is no draw", () => {
    expect(tournamentViewFrom(undefined, pending)).toBe("overview");
    expect(tournamentViewFrom(undefined, { status: "unavailable" })).toBe("overview");
  });

  it("opens on the bracket when the draw failed, where the retry is", () => {
    expect(tournamentViewFrom(undefined, { status: "error" })).toBe("bracket");
  });

  it("keeps the section the address names", () => {
    expect(tournamentViewFrom("bracket", pending)).toBe("bracket");
    expect(tournamentViewFrom("nope", pending)).toBe("overview");
  });
});
