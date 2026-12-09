/**
 * The hero drawn as a cartoon: smooth shapes with volume (every surface runs
 * from a lit side to a shaded one, light from the upper left) on a rig with an
 * elbow and a knee.
 *
 * The joints the scenes animate are where they always were — the near hand at
 * (-0.8, -15), the feet at (0, 0), the head's centre at (1, -46) — so a scene
 * never knows how the hero is drawn.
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
};

export type ToonLook = {
  /** Colour by role. `<role>2` is its shade and `<role>0` its light; both are derived when absent. */
  palette: Record<string, string>;
  /** Everything above the neck, around the head's centre (1, -46). */
  head: (face: HeroFace, paint: Paint) => ReactNode;
  /** Painted over the torso. */
  torso?: (paint: Paint) => ReactNode;
  /** What rides on the back. */
  back?: (paint: Paint) => ReactNode;
  /** Painted over the forearm, in its space: a cuff, a glove's hem. */
  cuff?: (paint: Paint) => ReactNode;
  /** The role of each part, when it is not the usual one. */
  upperArm?: string;
  forearm?: string;
  hand?: string;
  thigh?: string;
  shin?: string;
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

const isBase = (role: string): boolean => !/[02]$/.test(role);

function painter(character: MascotCharacter, palette: Record<string, string>): Paint {
  const paint = ((role: string) => `url(#ctxa-${character}-${role})`) as Paint;
  paint.flat = (role) => lit(palette[role]);
  paint.ink = INK;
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

const SHOE = "M-7.6 -5.4 H-0.6 C3.4 -5.4 5.8 -3 5.8 -0.6 Q5.8 0 5.2 0 H-7.8 Q-8.8 0 -8.8 -1 V-4.2 Q-8.8 -5.4 -7.6 -5.4 Z";
const SOLE = "M-8.8 -1.6 H5.6 Q5.8 0 5.2 0 H-7.8 Q-8.8 0 -8.8 -1 Z";
/** A mitten: the palm round the hand's point, a thumb on the side the hero faces. */
const MITT = "M-4.1 -0.4 C-4.1 -3 -2.2 -4.4 0 -4.4 C1.6 -4.4 2.8 -3.8 3.5 -2.8 C4.6 -3.6 6 -3 6 -1.8 C6 -0.8 5.2 -0.2 4.2 -0.1 C4.3 2.4 2.4 4.3 0 4.3 C-2.4 4.3 -4.1 2.4 -4.1 -0.4 Z";

const ARM_X = -0.8;
const LEG_X = -3.5;
/** Hands and feet are a toy's: large against the hose of a limb that carries them. */
const FOOT = 1.2;

type ArmProps = { look: ToonLook; paint: Paint; dx: number; tool?: ReactNode; forearm: string; hand: string };

function Arm({ look, paint, dx, tool, forearm, hand }: ArmProps): ReactElement {
  const upper = paint(look.upperArm ?? "top");
  const lower = paint(look.forearm ?? look.upperArm ?? "top");
  const mitt = paint(look.hand ?? "skin");
  const x = ARM_X + dx;
  const wrist = { transformOrigin: `${x}px -17px` };
  const handClass = `ctxa-hand ${hand} ${tool || hand ? "" : "ctxa-hand-idle"}`;
  const fore = (pass: Pass): ReactElement => (
    <>
      <Segment x={x} top={-21} bottom={-17} width={3.8} fill={lower} pass={pass} />
      {pass === "fill" && look.cuff && (
        <g transform={`translate(${x} 0) scale(0.68 1) translate(${-ARM_X} 0)`}>{look.cuff(paint)}</g>
      )}
      <g className={handClass} style={wrist}>
        {pass === "ink" ? (
          <path d={MITT} transform={`translate(${x} -15)`} fill={INK} stroke={INK} strokeWidth={LINE * 2} />
        ) : (
          <>
            {tool}
            <path d={MITT} transform={`translate(${x} -15)`} fill={mitt} stroke="none" />
          </>
        )}
      </g>
    </>
  );
  const elbow = { transformOrigin: `${x}px -21px` };
  return (
    <>
      <g className={`ctxa-forearm ${forearm}`} style={elbow}>
        {fore("ink")}
      </g>
      <Segment x={x} top={-27} bottom={-21} width={4} fill={upper} pass="ink" />
      <Segment x={x} top={-27} bottom={-21} width={4} fill={upper} pass="fill" />
      <g className={`ctxa-forearm ${forearm}`} style={elbow}>
        {fore("fill")}
      </g>
    </>
  );
}

type LegProps = { look: ToonLook; paint: Paint; dx: number; shin: string; foot: string };

function Leg({ look, paint, dx, shin, foot }: LegProps): ReactElement {
  const thigh = paint(look.thigh ?? "pants");
  const lower = paint(look.shin ?? look.thigh ?? "pants");
  const x = LEG_X + dx;
  const knee = { transformOrigin: `${x}px -7.5px` };
  const ankle = { transformOrigin: `${x}px -3px` };
  const shoe = `translate(${x} 0) scale(${FOOT}) translate(${-LEG_X} 0)`;
  return (
    <>
      <g className={`ctxa-shin ${shin}`} style={knee}>
        <Segment x={x} top={-7.5} bottom={-3.5} width={4.2} fill={lower} pass="ink" />
        <g className={`ctxa-foot ${foot}`} style={ankle}>
          <path d={SHOE} transform={shoe} fill={INK} stroke={INK} strokeWidth={(LINE * 2) / FOOT} strokeLinejoin="round" />
        </g>
      </g>
      <Segment x={x} top={-12.5} bottom={-7.5} width={4.6} fill={thigh} pass="ink" />
      <Segment x={x} top={-12.5} bottom={-7.5} width={4.6} fill={thigh} pass="fill" />
      <g className={`ctxa-shin ${shin}`} style={knee}>
        <Segment x={x} top={-7.5} bottom={-3.5} width={4.2} fill={lower} pass="fill" />
        <g className={`ctxa-foot ${foot}`} style={ankle}>
          <g transform={shoe} stroke="none">
            <path d={SHOE} fill={paint("shoe")} />
            <path d={SOLE} fill={paint.flat("sole" in look.palette ? "sole" : "white")} />
          </g>
        </g>
      </g>
    </>
  );
}

const TORSO = "M-9.6 -24 C-9.6 -30 -6 -32.2 0 -32.2 C5.6 -32.2 9 -30 9 -24 L8.6 -15 C8.6 -12.6 6.6 -11.4 4 -11.4 H-5 C-8 -11.4 -9.9 -12.6 -9.9 -15 Z";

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
          <Arm look={look} paint={paint} dx={5} forearm={farForearm} hand={farHand} />
        </g>
      </g>
      <g className={`ctxa-leg-far ${farLeg}`} style={{ filter: "brightness(0.86)" }}>
        <Leg look={look} paint={paint} dx={6} shin={farShin} foot={farFoot} />
      </g>
      <g className="ctxa-upper">
        <g className="ctxa-jiggle">
          {look.back?.(paint)}
          {load}
        </g>
      </g>
      <g className={`ctxa-leg-near ${nearLeg}`}>
        <Leg look={look} paint={paint} dx={0} shin={nearShin} foot={nearFoot} />
      </g>
      <g className="ctxa-upper">
        <g className="ctxa-chest">
          <ellipse cx="-0.4" cy="-13" rx="6.6" ry="3.4" fill={paint(look.thigh ?? "pants")} />
          <g transform="translate(-0.05 -0.84) scale(0.9 0.93)">
            <path d={TORSO} fill={paint("top")} strokeWidth={LINE / 0.9} />
            {look.torso?.(paint)}
          </g>
          <ellipse cx="1.5" cy="-31.6" rx="7.5" ry="2.4" fill={INK} opacity="0.22" stroke="none" />
        </g>
        <g className={`ctxa-head ${head}`}>
          <g className="ctxa-bob">{look.head(face, paint)}</g>
        </g>
        <g className={`ctxa-arm ${arm}`}>
          <Arm look={look} paint={paint} dx={0} tool={tool} forearm={forearm} hand={hand} />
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
  /** Painted between the eyes and the mouth: a nose, a moustache. */
  children?: ReactNode;
};

/** Eyes, brows and a mouth on the side of the head the hero faces. */
export function Face({ face, paint, iris, brow = INK, dots = false, mouth = true, children }: FaceOptions & { face: HeroFace; paint: Paint }): ReactElement {
  const eyes: [number, number][] = [
    [4.8, 2.6],
    [11, 2],
  ];
  const pupil = iris ? paint.flat(iris) : INK;
  return (
    <g>
      <ellipse cx="1.4" cy="-39" rx="2.8" ry="1.6" fill="#FF7A90" opacity="0.32" stroke="none" />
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
      <g fill="none" stroke={brow} strokeWidth="1.3">
        {face === "tired" ? (
          <path d="M2 -47.8 L7.2 -47.2 M9.4 -47.2 L13.2 -47.8" />
        ) : face === "happy" ? (
          <path d="M2.2 -48.6 Q4.8 -50 7.4 -48.8 M9.4 -48.8 Q11.2 -50 13 -48.6" />
        ) : (
          <path d="M2.2 -48 L7.4 -48.6 M9.4 -48.6 L13 -48" />
        )}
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

/** A bare head with an ear, before hair and hats. */
export function Skull({ paint }: { paint: Paint }): ReactElement {
  return (
    <>
      <ellipse cx="-9.6" cy="-42.6" rx="3" ry="3.6" fill={paint("skin")} />
      <ellipse cx="1" cy="-46" rx="14.4" ry="13.8" fill={paint("skin")} />
      <path d="M-10.4 -43.4 Q-9 -42.6 -9.6 -41" fill="none" strokeWidth="0.8" opacity="0.6" />
    </>
  );
}
