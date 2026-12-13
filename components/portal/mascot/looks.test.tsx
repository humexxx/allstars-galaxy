import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { MASCOT_CHARACTER_LABELS, MASCOT_CHARACTERS } from "@/types/preferences";

import { Hero, HeroHead } from "./characters";
import { LOOKS } from "./looks";
import type { HeroFace } from "./toon";

const FACES: HeroFace[] = ["calm", "happy", "tired"];

describe("mascot looks", () => {
  it("has a look and a label for every character", () => {
    for (const id of MASCOT_CHARACTERS) {
      expect(LOOKS[id]).toBeDefined();
      expect(MASCOT_CHARACTER_LABELS[id]).toBeTruthy();
    }
  });

  it.each(MASCOT_CHARACTERS)("%s paints only colours its palette holds", (id) => {
    const roles = Object.keys(LOOKS[id].palette);
    for (const face of FACES) {
      const svg = renderToStaticMarkup(
        <svg>
          <Hero character={id} face={face} />
        </svg>
      );
      expect(svg).not.toContain("undefined");
      const defined = new Set([...svg.matchAll(/id="ctxa-[a-z]+-([a-z0-9]+)"/g)].map((m) => m[1]));
      for (const [, role] of svg.matchAll(/url\(#ctxa-[a-z]+-([a-z0-9]+)\)/g)) expect(defined).toContain(role);
      expect(roles).toContain("shoe");
    }
  });

  it.each(MASCOT_CHARACTERS)("%s keeps the joints a scene animates", (id) => {
    const svg = renderToStaticMarkup(
      <svg>
        <Hero character={id} arm="a" farArm="b" nearLeg="c" farLeg="d" head="e" forearm="f" farForearm="g" nearShin="h" farShin="i" hand="j" farHand="k" nearFoot="l" farFoot="m" />
      </svg>
    );
    for (const cls of ["ctxa-arm a", "ctxa-arm-far b", "ctxa-leg-near c", "ctxa-leg-far d", "ctxa-head e", "ctxa-forearm f", "ctxa-forearm g", "ctxa-shin h", "ctxa-shin i", "ctxa-foot l", "ctxa-foot m"]) {
      expect(svg).toContain(`class="${cls}"`);
    }
    expect(svg).toMatch(/class="ctxa-hand j ?"/);
    expect(svg).toMatch(/class="ctxa-hand k ?"/);
  });

  it.each(MASCOT_CHARACTERS)("%s keeps what is painted on the body inside it", (id) => {
    const svg = renderToStaticMarkup(
      <svg>
        <Hero character={id} />
      </svg>
    );
    expect(svg).toContain(`<clipPath id="ctxa-clip-${id}">`);
    expect(Object.keys(LOOKS[id].palette)).not.toContain("clip");
  });

  it.each(MASCOT_CHARACTERS)("%s has a head for every face", (id) => {
    const heads = FACES.map((face) =>
      renderToStaticMarkup(
        <svg>
          <HeroHead character={id} face={face} />
        </svg>
      )
    );
    expect(new Set(heads).size).toBe(FACES.length);
  });
});
