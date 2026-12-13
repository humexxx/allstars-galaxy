/**
 * The hero drawn as a round cartoon creature: one soft bean that is head and
 * body at once, a face high on the side it looks to (so what the hands hold
 * sits under it, not over it), two stub arms and two large feet.
 * Every surface runs from a lit side to a shaded one, light from the upper left.
 *
 * A look paints the ball in its own space, centre (1, -39.7); the rig sets it
 * on the feet. The joints a scene animates are where they always were — the
 * near hand at (-0.8, -15), the feet at (0, 0) — so a scene never knows how the
 * hero is drawn.
 */
import type { ReactElement, ReactNode } from "react";

import type { MascotCharacter } from "@/types/preferences";


export type HeroFace = "calm" | "happy" | "tired";

export type Paint = {
  /** A surface with volume: the role's light, base and shade. */
  (role: string): string;
  /** The role's plain colour, for details too small to shade. */
  flat: (role: string) => string;
  ink: string;
  /** Keeps what is painted on the ball inside it. */
  clip: string;
};

export type ToonLook = {
  /** Colour by role. `<role>2` is its shade and `<role>0` its light; both are derived when absent. */
  palette: Record<string, string>;
  /** The ball and all that is on it, around its centre (1, -39.7). */
  head: (face: HeroFace, paint: Paint) => ReactNode;
  /** What rides behind the ball, in the hero's space: a pack, a tail. */
  back?: (paint: Paint) => ReactNode;
  /** The role of each part, when it is not the usual one. */
  arm?: string;
  hand?: string;
};

const INK = "var(--ctxa-ink, #2A2840)";
const LINE = 1.3;

const lit = (hex: string): string => `color-mix(in oklab, ${hex} var(--ctxa-lit, 100%), #000)`;

function shades(palette: Record<string, string>, role: string): [string, string, string] {
  const base = palette[role];
  return [
    palette[`${role}0`] ?? `color-mix(in oklab, ${base} 68%, #fff)`,
    base,
    palette[`${role}2`] ?? `color-mix(in oklab, ${base} 76%, #1b1a3a)`,
  ];
}

/** The ball, in a look's space. */
const BALL = { cx: 1, cy: -39.7, rx: 16, ry: 20.5 };
/** How much larger than a look draws it the ball stands. */
const SCALE = 1;
/** The ball stands ahead of the near arm, so an arm at rest never crosses the face. */
const AHEAD = 9.5;
/** The ball's centre once it stands on its feet, its foot a little above the ground they stand on. */
const CENTRE = { x: AHEAD + 0.5, y: -3.2 - BALL.ry * SCALE };
/** A look's space onto the feet. A scene that hangs something on the ball (a headset) draws it in this space too. */
export const SEAT = `translate(${CENTRE.x - BALL.cx * SCALE} ${CENTRE.y - BALL.cy * SCALE}) scale(${SCALE})`;

const isBase = (role: string): boolean => !/[02]$/.test(role);

function painter(character: MascotCharacter, palette: Record<string, string>): Paint {
  const paint = ((role: string) => `url(#ctxa-${character}-${role})`) as Paint;
  paint.flat = (role) => lit(palette[role]);
  paint.ink = INK;
  paint.clip = `url(#ctxa-clip-${character})`;
  return paint;
}

/** One gradient per colour. Identical for every copy of a character on the page. */
function Gradients({ character, palette }: { character: MascotCharacter; palette: Record<string, string> }): ReactElement {
  return (
    <defs>
      {Object.keys(palette)
        .filter(isBase)
        .map((role) => {
          const [light, base, shade] = shades(palette, role);
          return (
            <radialGradient key={role} id={`ctxa-${character}-${role}`} cx="0.3" cy="0.22" r="0.95">
              <stop offset="0" style={{ stopColor: lit(light) }} />
              <stop offset="0.45" style={{ stopColor: lit(base) }} />
              <stop offset="1" style={{ stopColor: lit(shade) }} />
            </radialGradient>
          );
        })}
      <clipPath id={`ctxa-clip-${character}`}>
        <ellipse {...BALL} />
      </clipPath>
    </defs>
  );
}

type Pass = "ink" | "fill";

/** A limb segment: a capsule from one joint down to the next. */
function Segment({ x, top, bottom, width, fill, pass }: { x: number; top: number; bottom: number; width: number; fill: string; pass: Pass }): ReactElement {
  const rect = { x: x - width / 2, y: top - width / 2, width, height: bottom - top + width, rx: width / 2 };
  return pass === "ink" ? (
    <rect {...rect} fill={INK} stroke={INK} strokeWidth={LINE * 2} />
  ) : (
    <rect {...rect} fill={fill} stroke="none" />
  );
}

/** A foot round the ankle's point: a bean, toes to the side the hero faces. */
const FOOT = "M-6.6 -3.4 C-6.6 -6.8 -3.4 -8.4 0.6 -8.4 C6.4 -8.4 11 -5.8 11 -2.6 C11 -0.9 10 0 8.6 0 H-4.6 C-5.8 0 -6.6 -1 -6.6 -3.4 Z";
const SOLE = "M-6.5 -2 H10.9 C10.8 -0.8 10 0 8.6 0 H-4.6 C-5.8 0 -6.5 -0.8 -6.5 -2 Z";

const ARM_X = -0.8;
const LEG_X = 2.5;
/** The far arm hangs from the ball's far side, or the ball would hide all of it. */
const FAR_ARM = { dx: 23.8, dy: 6 };

/** A mitten round the hand's point: a palm, and a thumb on the side the hero faces. */
const MITT = "M-4.4 -0.2 C-4.4 -3 -2.4 -4.6 0 -4.6 C1.6 -4.6 2.9 -4 3.7 -2.9 C4.9 -3.7 6.3 -3 6.3 -1.7 C6.3 -0.7 5.5 -0.1 4.5 0 C4.5 2.6 2.5 4.6 0 4.6 C-2.5 4.6 -4.4 2.6 -4.4 -0.2 Z";

type ArmProps = { look: ToonLook; paint: Paint; dx: number; dy: number; tool?: ReactNode; forearm: string; hand: string };

/**
 * A short, plump arm sewn on at the shoulder: sleeve to the wrist, then a
 * mitten larger than the arm that carries it. Ink first and colour after, so
 * the elbow bends without a seam.
 */
function Arm({ look, paint, dx, dy, tool, forearm, hand }: ArmProps): ReactElement {
  const sleeve = paint(look.arm ?? "skin");
  const mitt = paint(look.hand ?? look.arm ?? "skin");
  const x = ARM_X + dx;
  const wrist = { transformOrigin: `${x}px ${-17 + dy}px` };
  const handClass = `ctxa-hand ${hand} ${tool || hand ? "" : "ctxa-hand-idle"}`;
  const place = `translate(${x} ${-15 + dy})`;
  const fore = (pass: Pass): ReactElement => (
    <>
      <Segment x={x} top={-21 + dy} bottom={-17.6 + dy} width={5.4} fill={sleeve} pass={pass} />
      <g className={handClass} style={wrist}>
        {pass === "ink" ? (
          <path d={MITT} transform={place} fill={INK} stroke={INK} strokeWidth={LINE * 2} />
        ) : (
          <>
            {tool}
            <path d={MITT} transform={place} fill={mitt} stroke="none" />
            {look.hand && look.hand !== look.arm && <path d={`M${x - 3.4} ${-18 + dy} H${x + 3.4}`} fill="none" strokeWidth="0.9" opacity="0.55" />}
          </>
        )}
      </g>
    </>
  );
  const elbow = { transformOrigin: `${x}px ${-21 + dy}px` };
  return (
    <>
      <g className={`ctxa-forearm ${forearm}`} style={elbow}>
        {fore("ink")}
      </g>
      <Segment x={x} top={-26 + dy} bottom={-21 + dy} width={6} fill={sleeve} pass="ink" />
      <Segment x={x} top={-26 + dy} bottom={-21 + dy} width={6} fill={sleeve} pass="fill" />
      <g className={`ctxa-forearm ${forearm}`} style={elbow}>
        {fore("fill")}
      </g>
    </>
  );
}

type LegProps = { look: ToonLook; paint: Paint; dx: number; shin: string; foot: string };

/** No leg to see: the foot hangs off the hip and the knee, and swings where they send it. */
function Leg({ look, paint, dx, shin, foot }: LegProps): ReactElement {
  const x = LEG_X + dx;
  return (
    <g className={`ctxa-shin ${shin}`} style={{ transformOrigin: `${x}px -7.5px` }}>
      <g className={`ctxa-foot ${foot}`} style={{ transformOrigin: `${x}px -3px` }}>
        <g transform={`translate(${x} 0)`}>
          <path d={FOOT} fill={paint("shoe")} />
          {"sole" in look.palette && <path d={SOLE} fill={paint.flat("sole")} stroke="none" />}
          <path d={FOOT} fill="none" />
        </g>
      </g>
    </g>
  );
}

export type ToonHeroProps = {
  character: MascotCharacter;
  look: ToonLook;
  face: HeroFace;
  tool?: ReactNode;
  load?: ReactNode;
  arm: string;
  farArm: string;
  nearLeg: string;
  farLeg: string;
  head: string;
  forearm: string;
  farForearm: string;
  nearShin: string;
  farShin: string;
  hand: string;
  farHand: string;
  nearFoot: string;
  farFoot: string;
};

export function ToonHead({ character, look, face }: { character: MascotCharacter; look: ToonLook; face: HeroFace }): ReactElement {
  const paint = painter(character, look.palette);
  return (
    <g stroke={INK} strokeWidth={LINE} strokeLinejoin="round" strokeLinecap="round">
      <Gradients character={character} palette={look.palette} />
      <g className="ctxa-bob">{look.head(face, paint)}</g>
    </g>
  );
}

export function ToonHero({ character, look, face, tool, load, arm, farArm, nearLeg, farLeg, head, forearm, farForearm, nearShin, farShin, hand, farHand, nearFoot, farFoot }: ToonHeroProps): ReactElement {
  const paint = painter(character, look.palette);
  return (
    <g stroke={INK} strokeWidth={LINE} strokeLinejoin="round" strokeLinecap="round">
      <Gradients character={character} palette={look.palette} />
      <g className="ctxa-upper">
        <g className={`ctxa-arm-far ${farArm}`} style={{ filter: "brightness(0.86)" }}>
          <Arm look={look} paint={paint} {...FAR_ARM} forearm={farForearm} hand={farHand} />
        </g>
      </g>
      <g className={`ctxa-leg-far ${farLeg}`} style={{ filter: "brightness(0.86)" }}>
        <Leg look={look} paint={paint} dx={6} shin={farShin} foot={farFoot} />
      </g>
      <g className="ctxa-upper">
        <g className="ctxa-jiggle">
          <g transform={`translate(${AHEAD} 0)`}>{look.back?.(paint)}</g>
          {load}
        </g>
        <g className="ctxa-chest">
          <g className={`ctxa-head ${head}`}>
            <g className="ctxa-bob">
              <g transform={SEAT} strokeWidth={LINE / SCALE}>
                {look.head(face, paint)}
              </g>
            </g>
          </g>
        </g>
      </g>
      <g className={`ctxa-leg-near ${nearLeg}`}>
        <Leg look={look} paint={paint} dx={0} shin={nearShin} foot={nearFoot} />
      </g>
      <g className="ctxa-upper">
        <g className={`ctxa-arm ${arm}`}>
          <Arm look={look} paint={paint} dx={0} dy={0} tool={tool} forearm={forearm} hand={hand} />
        </g>
      </g>
    </g>
  );
}

type FaceOptions = {
  /** The iris, when the eyes are not simply dark. */
  iris?: string;
  brow?: string;
  /** Plain dark eyes with a glint, for a creature. */
  dots?: boolean;
  /** No mouth: the character draws its own, or hides it under a moustache. */
  mouth?: boolean;
  /** No eyes or brows: the character draws its own. */
  eyes?: boolean;
  cheeks?: boolean;
  /** Moves the eyes and brows up (negative) or down. */
  eyeY?: number;
  /** Painted between the eyes and the mouth: a nose, a moustache. */
  children?: ReactNode;
};

/** Eyes, brows and a mouth on the side of the head the hero faces. */
export function Face({ face, paint, iris, brow = INK, dots = false, mouth = true, eyes: hasEyes = true, cheeks = true, eyeY = 0, children }: FaceOptions & { face: HeroFace; paint: Paint }): ReactElement {
  const eyes: [number, number][] = [
    [4.8, 2.6],
    [11, 2],
  ];
  const pupil = iris ? paint.flat(iris) : INK;
  return (
    <g>
      {cheeks && <ellipse cx="1.4" cy="-38.6" rx="2.8" ry="1.6" fill="#FF7A90" opacity="0.36" stroke="none" />}
      <g transform={`translate(0 ${eyeY})`} display={hasEyes ? undefined : "none"}>
      <g className="ctxa-glance">
      <g className="ctxa-blink">
        {eyes.map(([cx, rx]) =>
          dots ? (
            <g key={cx}>
              <ellipse cx={cx + 0.4} cy={-43} rx={rx - 0.4} ry={face === "tired" ? 1.3 : 2.6} fill={INK} stroke="none" />
              {face !== "tired" && <circle cx={cx} cy={-44} r={0.8} fill="#fff" stroke="none" />}
            </g>
          ) : face === "tired" ? (
            <g key={cx}>
              <path d={`M${cx - rx + 0.6} -43.4 H${cx + rx - 0.2} A${rx - 0.4} 2.4 0 0 1 ${cx - rx + 0.6} -43.4 Z`} fill={pupil} strokeWidth="0.9" />
            </g>
          ) : (
            <g key={cx}>
              <ellipse cx={cx + 0.3} cy={-43.2} rx={rx - 0.7} ry={3.1} fill={pupil} strokeWidth={iris ? 0.9 : 0} />
              {iris && <ellipse cx={cx + 0.5} cy={-42.8} rx={rx - 1.5} ry={1.7} fill={INK} stroke="none" />}
              <circle cx={cx - 0.1} cy={-44.4} r={0.75} fill="#fff" stroke="none" />
            </g>
          )
        )}
      </g>
      </g>
      <g fill="none" stroke={brow} strokeWidth="1.3">
        {face === "tired" ? (
          <path d="M2 -47.8 L7.2 -47.2 M9.4 -47.2 L13.2 -47.8" />
        ) : face === "happy" ? (
          <path d="M2.2 -48.6 Q4.8 -50 7.4 -48.8 M9.4 -48.8 Q11.2 -50 13 -48.6" />
        ) : (
          <path d="M2.2 -48 L7.4 -48.6 M9.4 -48.6 L13 -48" />
        )}
      </g>
      </g>
      {children}
      {!mouth ? null : face === "happy" ? (
        <path d="M5.4 -38.4 Q8.6 -34 12 -38.4 Z" fill="#7A2A3A" strokeWidth="0.9" />
      ) : face === "tired" ? (
        <path d="M6.6 -36.6 Q8.8 -37.6 11 -36.6" fill="none" strokeWidth="1.1" />
      ) : (
        <path d="M6 -37.8 Q8.8 -35.6 11.8 -38.4" fill="none" strokeWidth="1.1" />
      )}
    </g>
  );
}

type BallProps = {
  paint: Paint;
  /** What the ball is made of: skin, fur, metal. */
  role?: string;
  ear?: boolean;
  /** Painted on the ball and kept inside it: clothes, a belly, a muzzle. */
  children?: ReactNode;
};

/** The creature itself, before hair, hats and a face. */
export function Ball({ paint, role = "skin", ear = false, children }: BallProps): ReactElement {
  return (
    <>
      {ear && <ellipse cx="-10.4" cy="-43" rx="3" ry="3.6" fill={paint(role)} />}
      <ellipse {...BALL} fill={paint(role)} />
      {children && <g clipPath={paint.clip}>{children}</g>}
      <ellipse {...BALL} fill="none" />
      {ear && <path d="M-11.2 -43.8 Q-9.8 -43 -10.4 -41.4" fill="none" strokeWidth="0.8" opacity="0.6" />}
    </>
  );
}

/** Clothes on the belly: a neckline that follows the body's curve. */
export function Wear({ paint, role = "top", children }: { paint: Paint; role?: string; children?: ReactNode }): ReactElement {
  return (
    <>
      <path d="M-17 -34.5 Q1 -29 19 -34.5 V-17 H-17 Z" fill={paint(role)} />
      {children}
    </>
  );
}
