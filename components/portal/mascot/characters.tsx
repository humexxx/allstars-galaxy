/**
 * The hero: one rig, drawn as whichever character the reader picked.
 *
 * Every character keeps the joints the scenes animate — the near hand at
 * (-0.8, -15), the feet at (0, 0) — so a scene never knows who is playing it.
 */
import type { ReactElement, ReactNode } from "react";

import { DEFAULT_MASCOT_CHARACTER, type MascotCharacter } from "@/types/preferences";

import { LOOKS } from "./looks";
import { ToonHead, ToonHero, type HeroFace } from "./toon";

export { SEAT } from "./toon";

/** The ball alone, in a look's own space, so a scene can seat it in a car. Centre (1, -39.7), facing right. */
export function HeroHead({
  face = "calm",
  character = DEFAULT_MASCOT_CHARACTER,
}: {
  face?: HeroFace;
  character?: MascotCharacter;
}): ReactElement {
  return <ToonHead character={character} look={LOOKS[character]} face={face} />;
}

export type HeroProps = {
  character?: MascotCharacter;
  face?: HeroFace;
  /** Painted in the near forearm's space, so it follows the hand. The hand is at (-0.8, -15). */
  tool?: ReactNode;
  /** Painted over whatever rides on the back, in the hero's space. */
  load?: ReactNode;
  /** Extra classes for the parts a scene animates. */
  arm?: string;
  farArm?: string;
  nearLeg?: string;
  farLeg?: string;
  head?: string;
  /** Below the elbow and the knee, for a scene that bends them. */
  forearm?: string;
  farForearm?: string;
  nearShin?: string;
  farShin?: string;
  /** The wrists and the ankles. */
  hand?: string;
  farHand?: string;
  nearFoot?: string;
  farFoot?: string;
};

/** The hero, facing right, feet at (0, 0). */
export function Hero({
  character = DEFAULT_MASCOT_CHARACTER,
  face = "calm",
  tool,
  load,
  arm = "",
  farArm = "",
  nearLeg = "",
  farLeg = "",
  head = "",
  forearm = "",
  farForearm = "",
  nearShin = "",
  farShin = "",
  hand = "",
  farHand = "",
  nearFoot = "",
  farFoot = "",
}: HeroProps): ReactElement {
  return (
    <ToonHero
      character={character}
      look={LOOKS[character]}
      face={face}
      tool={tool}
      load={load}
      arm={arm}
      farArm={farArm}
      nearLeg={nearLeg}
      farLeg={farLeg}
      head={head}
      forearm={forearm}
      farForearm={farForearm}
      nearShin={nearShin}
      farShin={farShin}
      hand={hand}
      farHand={farHand}
      nearFoot={nearFoot}
      farFoot={farFoot}
    />
  );
}

/** The character standing still on nothing: what the settings picker shows. */
export function HeroPortrait({ character, className }: { character: MascotCharacter; className?: string }): ReactElement {
  return (
    <svg viewBox="-22 -62 60 65" className={className} aria-hidden="true" focusable="false">
      <Hero character={character} />
    </svg>
  );
}
