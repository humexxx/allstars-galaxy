import { describe, expect, it } from "vitest";

import { toTeam } from "./lol-parse";

describe("toTeam", () => {
  it("puts a logo on a dark disc, whatever the team's own colour", () => {
    // T1's red logo on T1's red disc could not be seen.
    expect(toTeam({ name: "T1", code: "T1", image: "https://static.lolesports.com/teams/t1.png" }))
      .toMatchObject({
        logoUrl: "https://am-a.akamaihd.net/image?resize=96:&f=https%3A%2F%2Fstatic.lolesports.com%2Fteams%2Ft1.png",
        primaryColor: "#222",
      });
    expect(toTeam({ name: "Fnatic", code: "FNC", image: "https://static.lolesports.com/teams/fnc.png" }))
      .toMatchObject({ primaryColor: "#222" });
  });

  it("asks for a logo the feed lists as http:// over https", () => {
    expect(toTeam({ name: "KC", code: "KC", image: "http://static.lolesports.com/teams/kc.png" }).logoUrl).toBe(
      "https://am-a.akamaihd.net/image?resize=96:&f=https%3A%2F%2Fstatic.lolesports.com%2Fteams%2Fkc.png"
    );
  });

  it("keeps the team's colour for a badge drawn as its initials", () => {
    expect(toTeam({ name: "T1", code: "T1" })).toMatchObject({ logoUrl: undefined, primaryColor: "#E2012D" });
    expect(toTeam({ name: "Unknown", code: "UNK" }).primaryColor).toBe("#222");
  });
});
