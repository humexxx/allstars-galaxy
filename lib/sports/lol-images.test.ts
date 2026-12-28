import { describe, expect, it } from "vitest";

import { lolImage } from "./lol-images";

const T1 = "https://am-a.akamaihd.net/image?resize=96:&f=https%3A%2F%2Fstatic.lolesports.com%2Fteams%2Ft1.png";

describe("lolImage", () => {
  it("asks the resizer for the drawn size, over https", () => {
    expect(lolImage("https://static.lolesports.com/teams/t1.png")).toBe(T1);
    expect(lolImage("http://static.lolesports.com/teams/t1.png")).toBe(T1);
    expect(lolImage("https://static.lolesports.com/teams/t1.png", 48)).toContain("?resize=48:&f=");
  });

  it("leaves another host's picture, and one already resized, alone", () => {
    expect(lolImage("https://cdn.example/t1.png")).toBe("https://cdn.example/t1.png");
    expect(lolImage(T1)).toBe(T1);
  });

  it("has nothing for a team without a logo", () => {
    expect(lolImage(undefined)).toBeUndefined();
  });
});
