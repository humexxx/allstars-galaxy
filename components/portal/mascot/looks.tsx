/**
 * Who the hero can be drawn as. Every character is the same round creature on
 * the same rig, so every scene plays unchanged, and differs in what is painted
 * on the ball: a face, a palette, and whatever grows out of it or rides behind.
 */
import type { MascotCharacter } from "@/types/preferences";

import { Ball, Face, Wear, type ToonLook } from "./toon";

const SKIN = { skin: "#FFD9B8", skin2: "#EFAE85", white: "#FFFFFF" } as const;

const MOUTH = "#7A2A3A";

/** Hair down the back of the head, behind the ear. */
const NAPE = "M-13.2 -52 C-16.2 -45 -15 -37.6 -11.2 -33 C-9.8 -36.4 -8.2 -39.2 -6.2 -42 L-4 -53 Z";

const explorer: ToonLook = {
  palette: {
    skin: "#FFD9B8",
    skin2: "#EFAE85",
    hair: "#7A4A2B",
    hat: "#465070",
    top: "#5B6CF0",
    pants: "#3F4566",
    shoe: "#F0554D",
    pack: "#F59E42",
    gold: "#FFC83D",
    white: "#FFFFFF",
    sole: "#FFFFFF",
  },
  head: (face, paint) => (
    <>
      <path
        d="M-13.6 -50 C-16.4 -44 -15 -37 -11.6 -33.2 C-10.8 -35.6 -9.8 -37.2 -8.6 -38.4 C-7.8 -36.4 -6.8 -35.2 -5.6 -34.4 C-5.2 -38 -4.6 -41 -3.2 -45 L-3 -52 Z"
        fill={paint("hair")}
      />
      <Ball paint={paint} ear>
        <Wear paint={paint}>
          <path d="M-17 -29.6 Q1 -24.2 19 -29.6" fill="none" stroke={paint.flat("white")} strokeWidth="1.6" />
          <path d="M9 -25.6 V-17" fill="none" strokeWidth="0.9" opacity="0.5" />
        </Wear>
      </Ball>
      <path
        d="M-13 -51 C-14.6 -46 -14.2 -41 -12.6 -37.4 C-11.6 -39.6 -10.4 -41.4 -8.8 -42.6 C-8.2 -40.6 -7.4 -39.4 -6.2 -38.6 C-5.8 -41.4 -5 -43.6 -3.6 -45.6 C-2.6 -47.6 0 -49.4 1.6 -49.8 C2.4 -48.6 3 -47.4 3.4 -45.8 C5 -46.8 6.2 -48.2 7 -50 C8 -49.4 8.8 -48.4 9.4 -47.2 C11.4 -48 13 -49.6 14 -51.6 L10 -56 L-6 -56 Z"
        fill={paint("hair")}
      />
      <Face face={face} paint={paint} brow={paint.flat("hair")}>
              </Face>
      <path d="M-13.8 -49.6 C-14.6 -60 -6 -65.2 2 -64.8 C10 -64.4 16 -59 16.2 -51.6 C9 -54.2 -5 -54.2 -13.8 -49.6 Z" fill={paint("hat")} />
      <path
        d="M-13.8 -49.6 C-5 -54.2 9 -54.2 16.2 -51.6 L16 -54.4 C9 -57 -5 -57 -13.9 -52.6 Z"
        fill="#000"
        opacity="0.22"
        stroke="none"
      />
      <path d="M10 -55.4 C16 -57.4 24 -55.8 26.2 -51.6 C26.8 -49.6 23.4 -49 20 -49.6 C16 -50.2 13 -51 10.4 -51.6 Z" fill={paint("hat")} />
      <path d="M-9.6 -58 Q-7 -62.4 -2 -63.2" fill="none" stroke="#fff" strokeWidth="1.2" opacity="0.35" />
      <path d="M2.6 -63 L-0.6 -59.4 H2 L0.6 -56.2 L4.6 -60.4 H2 Z" fill={paint.flat("gold")} strokeWidth="0.7" />
    </>
  ),
  back: (paint) => (
    <>
      <rect x="-25.6" y="-31" width="13" height="17.4" rx="4.8" fill={paint("pack")} />
      <path d="M-25.4 -24.6 Q-19 -21.8 -13 -24.6" fill="none" strokeWidth="0.9" opacity="0.6" />
      <rect x="-21.6" y="-24.2" width="3" height="3.8" rx="0.8" fill={paint.flat("gold")} strokeWidth="0.7" />
    </>
  ),
  arm: "top",
  hand: "skin",
};

const fox: ToonLook = {
  palette: { fur: "#F28A3C", fur2: "#D2662A", cream: "#FFF3DF", dark: "#4A2E22", pink: "#F5A3B5", shoe: "#4A2E22" },
  head: (face, paint) => (
    <>
      <g className="ctxa-flop" style={{ transformOrigin: "10px -57px", animationDelay: "-0.6s" }}>
        <path d="M5 -56 Q9.6 -66 12.6 -71 Q15.6 -63 15.6 -54 Z" fill={paint("fur")} />
        <path d="M10.6 -66.6 Q11.6 -69 12.6 -71 Q14 -67.4 14.8 -63.4 Z" fill={paint.flat("dark")} strokeWidth="0.8" />
      </g>
      <Ball paint={paint} role="fur">
        <path d="M-6 -17 C-9 -30 -1 -42 8 -42 C13 -42 17 -39.6 19 -36.6 V-17 Z" fill={paint.flat("cream")} strokeWidth="0.9" />
      </Ball>
      <g className="ctxa-flop" style={{ transformOrigin: "-5px -57px" }}>
        <path d="M-11.6 -53 Q-10.6 -64 -7.6 -71.6 Q-1.6 -66 2.4 -58.4 Z" fill={paint("fur")} />
        <path d="M-8.6 -57.4 Q-8 -63 -6.6 -66.6 Q-3.4 -63 -1.4 -59.4 Z" fill={paint.flat("pink")} stroke="none" />
        <path d="M-9.6 -65.2 Q-8.8 -68.6 -7.6 -71.6 Q-5.2 -69.4 -3.2 -66.6 Z" fill={paint.flat("dark")} strokeWidth="0.8" />
      </g>
      <Face face={face} paint={paint} dots brow="none">
        <ellipse cx="14.9" cy="-40.6" rx="1.7" ry="1.3" fill={paint.ink} stroke="none" />
      </Face>
    </>
  ),
  back: (paint) => (
    <g className="ctxa-flop" style={{ transformOrigin: "-14px -12px", animationDelay: "-1.1s" }}>
      <path d="M-13 -8.6 C-27 -5.6 -35 -16 -31 -28 C-29 -34.4 -22 -35.4 -20 -30 C-23 -23.6 -21 -17.6 -13 -17.6 Z" fill={paint("fur")} />
      <path d="M-31 -28 C-29 -34.4 -22 -35.4 -20 -30 C-22.4 -26.4 -27 -25.6 -31 -28 Z" fill={paint.flat("cream")} strokeWidth="0.9" />
    </g>
  ),
  arm: "fur",
  hand: "dark",
};

const frog: ToonLook = {
  palette: { fur: "#74C84E", fur2: "#4E9E36", belly: "#EAF7BE", white: "#FFFFFF", shoe: "#58AE3C" },
  head: (face, paint) => (
    <>
      <Ball paint={paint} role="fur">
        <path d="M-8 -17 C-11 -29 -1 -35.4 8 -35.4 C13 -35.4 17 -34.6 19 -32.4 V-17 Z" fill={paint.flat("belly")} strokeWidth="0.9" />
      </Ball>
      {(
        [
          [12.2, -58, 4.6],
          [3.6, -58.6, 5.6],
        ] as const
      ).map(([cx, cy, r]) => (
        <g key={cx}>
          <circle cx={cx} cy={cy} r={r} fill={paint("fur")} />
          <g className="ctxa-blink" style={{ transformOrigin: `${cx}px ${cy}px` }}>
            <circle cx={cx + 0.5} cy={cy + 0.2} r={r - 1.5} fill={paint.flat("white")} strokeWidth="0.9" />
            {face === "happy" ? (
              <path d={`M${cx - 1.6} ${cy + 0.9} Q${cx + 0.7} ${cy - 2.6} ${cx + 3} ${cy + 0.9}`} fill="none" strokeWidth="1.4" />
            ) : (
              <>
                <ellipse cx={cx + 1.2} cy={cy + (face === "tired" ? 1.3 : 0.3)} rx={r - 3.2} ry={r - 2.8} fill={paint.ink} stroke="none" />
                <circle cx={cx + 0.5} cy={cy - 0.7} r="0.7" fill="#fff" stroke="none" />
                {face === "tired" && <path d={`M${cx - r + 1.2} ${cy - 1} H${cx + r - 0.4}`} fill="none" strokeWidth="1.5" stroke={paint.flat("fur2")} />}
              </>
            )}
          </g>
        </g>
      ))}
      <Face face={face} paint={paint} eyes={false} mouth={false}>
        <path d="M12.2 -45.4 v0.4 M14.6 -45.4 v0.4" fill="none" strokeWidth="1.1" />
        {face === "happy" ? (
          <path d="M1.6 -41 Q9 -32.4 15.8 -41.4 Z" fill={MOUTH} strokeWidth="0.9" />
        ) : face === "tired" ? (
          <path d="M3.6 -38.6 Q9 -39.6 14.6 -38.6" fill="none" strokeWidth="1.1" />
        ) : (
          <path d="M1.6 -40.4 Q9 -35.2 15.8 -40.8" fill="none" strokeWidth="1.1" />
        )}
      </Face>
    </>
  ),
  arm: "fur",
  hand: "fur",
};

const robot: ToonLook = {
  palette: { steel: "#C3CCDC", steel2: "#8E99B3", dark: "#2F3650", glow: "#5EEAD4", red: "#F0554D", gold: "#FFC83D", shoe: "#7C88A6" },
  head: (face, paint) => (
    <>
      <g className="ctxa-flop" style={{ transformOrigin: "1px -60px" }}>
        <path d="M1 -60 V-67" fill="none" strokeWidth="1.6" />
        <circle cx="1" cy="-68.6" r="2.4" fill={paint("red")} />
      </g>
      <Ball paint={paint} role="steel">
        <path d="M-1 -51 H12 Q17 -51 17 -46 V-41.6 Q17 -36.6 12 -36.6 H-1 Q-5 -36.6 -5 -41.6 V-46 Q-5 -51 -1 -51 Z" fill={paint.flat("dark")} />
        <path d="M-17 -33 Q1 -27.6 19 -33" fill="none" strokeWidth="0.9" opacity="0.5" />
        <rect x="2.6" y="-28.6" width="11.4" height="6.6" rx="2" fill={paint.flat("steel2")} strokeWidth="0.8" />
        <circle cx="5.8" cy="-25.3" r="1.4" fill={paint.flat(face === "tired" ? "red" : "gold")} strokeWidth="0.6" />
        <path d="M8.8 -26.2 H11.6 M8.8 -24.4 H11.6" fill="none" stroke={paint.flat("glow")} strokeWidth="1" />
      </Ball>
      <circle cx="-9.6" cy="-44" r="3.6" fill={paint("steel")} />
      <circle cx="-9.6" cy="-44" r="1.3" fill={paint.flat("dark")} stroke="none" />
      <g fill="none" stroke={paint.flat("glow")} strokeWidth="1.5">
        <g className="ctxa-blink" style={{ transformOrigin: "7.5px -44.6px" }}>
          {face === "happy" ? (
            <path d="M1.8 -43.6 Q4.2 -48.2 6.6 -43.6 M9.4 -43.8 Q11.4 -48 13.4 -43.8" />
          ) : face === "tired" ? (
            <path d="M1.8 -44.6 H6.6 M9.4 -44.6 H13.4" />
          ) : (
            <g fill={paint.flat("glow")} stroke="none">
              <rect x="2.2" y="-48" width="4" height="6" rx="1.8" />
              <rect x="9.6" y="-48" width="3.4" height="6" rx="1.6" />
            </g>
          )}
        </g>
        {face === "happy" ? <path d="M5 -40.4 Q7.8 -38 10.6 -40.4" strokeWidth="1.1" /> : <path d="M5.6 -39.6 H10" strokeWidth="1.1" />}
      </g>
    </>
  ),
  arm: "shoe",
  hand: "steel",
};

const cat: ToonLook = {
  palette: { fur: "#AAB0C6", fur2: "#7F86A2", stripe: "#737A96", cream: "#F8F3EC", pink: "#F5A3B5", eye: "#5DBB63", shoe: "#F8F3EC" },
  head: (face, paint) => (
    <>
      <path d="M5.4 -56 Q9 -64 13.6 -68.6 Q16 -62 15.6 -54 Z" fill={paint("fur")} />
      <Ball paint={paint} role="fur">
        <path d="M-3 -17 C-6 -28 2 -40.4 9.4 -40.4 C14 -40.4 17 -38.6 19 -36 V-17 Z" fill={paint.flat("cream")} strokeWidth="0.9" />
        <path d="M-7.4 -61 L-5.4 -54.6 L-3 -61 Z M-1.6 -62 L0.6 -55.4 L3 -62 Z M-16 -47 L-9.6 -45.6 L-16 -43.4 Z M-16 -40.4 L-10.4 -39.4 L-16 -37 Z" fill={paint.flat("stripe")} stroke="none" />
      </Ball>
      <path d="M-11.4 -53 Q-11.6 -63 -9.6 -70 Q-3 -65.4 2 -58.6 Z" fill={paint("fur")} />
      <path d="M-8.8 -57.6 Q-8.8 -62.4 -8 -65.6 Q-4.6 -62.6 -2 -59.4 Z" fill={paint.flat("pink")} stroke="none" />
      <Face face={face} paint={paint} iris="eye" brow="none" mouth={false}>
        <path d="M13.6 -39.6 L21.4 -41 M13.6 -38.4 L21 -36.8 M4.6 -38.8 L-2.4 -40 M4.6 -37.6 L-2 -36.2" fill="none" strokeWidth="0.7" opacity="0.7" />
        <path d="M7.8 -40.8 H10.6 L9.2 -39.2 Z" fill={paint.flat("pink")} strokeWidth="0.7" />
        {face === "happy" ? (
          <path d="M6.2 -38.6 Q7.7 -36.8 9.2 -38.6 Q10.7 -36.8 12.2 -38.6 Q9.2 -33.6 6.2 -38.6 Z" fill={MOUTH} strokeWidth="0.9" />
        ) : face === "tired" ? (
          <path d="M7 -37.6 Q9.2 -38.4 11.4 -37.6" fill="none" strokeWidth="1" />
        ) : (
          <path d="M6.2 -38.6 Q7.7 -36.8 9.2 -38.6 Q10.7 -36.8 12.2 -38.6" fill="none" strokeWidth="1" />
        )}
      </Face>
    </>
  ),
  back: (paint) => (
    <g className="ctxa-flop" style={{ transformOrigin: "-15px -11px", animationDelay: "-0.9s" }}>
      <path d="M-14 -7.6 C-26 -6 -31.4 -15 -28.4 -24.6 C-27 -29.6 -21 -29 -22 -24 C-23.4 -18 -20.6 -14 -14 -14.4 Z" fill={paint("fur")} />
    </g>
  ),
  arm: "fur",
  hand: "cream",
};

const penguin: ToonLook = {
  palette: { fur: "#3D4A72", fur2: "#262F4E", white: "#FFFFFF", beak: "#F7A53B", beak2: "#D97F1E", shoe: "#F7A53B" },
  head: (face, paint) => (
    <>
      <g className="ctxa-flop" style={{ transformOrigin: "1px -60px" }}>
        <path d="M-1 -59.6 C-3.4 -64 -1 -67.4 2 -66 C2.4 -68.6 6.4 -68 5.4 -64.4 C5 -62.4 4 -60.6 3 -59.6 Z" fill={paint("fur")} />
      </g>
      <Ball paint={paint} role="fur">
        <path d="M19 -17 V-45 C18 -52 12.6 -54.6 8.8 -50.4 C5.4 -55 -2 -52.4 -3 -45.4 C-3.6 -36 -8 -27 -8 -17 Z" fill={paint.flat("white")} strokeWidth="0.9" />
      </Ball>
      <Face face={face} paint={paint} dots brow="none" mouth={false}>
        {face === "happy" ? (
          <>
            <path d="M10.8 -39.4 Q15 -39.4 17.6 -37.6 Q14 -35 11 -35.6 Z" fill={paint.flat("beak2")} strokeWidth="0.9" />
            <path d="M10.6 -42.2 Q16 -42.6 19.4 -40.2 Q15 -39 10.8 -39.4 Z" fill={paint.flat("beak")} strokeWidth="0.9" />
          </>
        ) : (
          <path d={face === "tired" ? "M10.6 -40.4 Q16 -40.4 19 -38 Q15 -36.4 10.8 -36.8 Z" : "M10.6 -41.6 Q16 -42 19.4 -39.4 Q15 -37 10.8 -37.4 Z"} fill={paint.flat("beak")} strokeWidth="0.9" />
        )}
      </Face>
    </>
  ),
  arm: "fur",
  hand: "fur",
};

const beagle: ToonLook = {
  palette: { fur: "#F8F1E6", fur2: "#D9CDBB", tan: "#CE8F4F", brown: "#7A4A2B", pink: "#F5A3B5", shoe: "#F8F1E6" },
  head: (face, paint) => (
    <>
      <path d="M13 -57 C18 -56 20.4 -50 19.6 -43.6 C19 -40.4 16 -40.6 15 -44 Z" fill={paint("brown")} />
      <Ball paint={paint} role="fur">
        <path d="M-17 -62 H19 V-44 C14.6 -46.6 12 -51 9.4 -56.6 C7 -51 4 -46.6 -1 -45 C-6 -43.4 -12 -42 -17 -40 Z" fill={paint.flat("tan")} strokeWidth="0.9" />
        <path d="M-17 -37 C-10 -38 -5.6 -32 -6.6 -25 C-7.4 -20.6 -12 -18.4 -17 -18.4 Z" fill={paint.flat("brown")} strokeWidth="0.9" />
      </Ball>
      <g className="ctxa-flop" style={{ transformOrigin: "-8px -55px" }}>
        <path d="M-8 -57 C-16 -57 -19.4 -48 -18.4 -39.6 C-17.6 -35 -12.6 -34.6 -10.6 -38.6 C-9 -43 -7 -49 -5 -54.6 Z" fill={paint("brown")} />
      </g>
      <Face face={face} paint={paint} dots brow="none">
        <ellipse cx="15.2" cy="-40.6" rx="2.1" ry="1.6" fill={paint.ink} stroke="none" />
      </Face>
    </>
  ),
  back: (paint) => (
    <g className="ctxa-flop" style={{ transformOrigin: "-14px -15px", animationDuration: "0.7s" }}>
      <path d="M-13 -13 C-20 -15 -24.6 -24 -22.6 -34 C-19.6 -35.4 -18.2 -33 -18.8 -29.6 C-19.4 -24.6 -17 -20.6 -12.6 -19.4 Z" fill={paint("tan")} />
      <path d="M-22.6 -34 C-19.6 -35.4 -18.2 -33 -18.8 -29.6 C-20.4 -29 -22 -29.4 -23 -30.4 Z" fill={paint.flat("fur")} strokeWidth="0.9" />
    </g>
  ),
  arm: "fur",
  hand: "fur",
};

const SASH = "M-17 -26.4 Q1 -21.4 19 -26.4 V-23.4 Q1 -18.4 -17 -23.4 Z";

const ninja: ToonLook = {
  palette: { ...SKIN, cloth: "#3F4474", cloth2: "#282C52", scarf: "#E5484D", scarf2: "#B32B33", shoe: "#2B2E52" },
  head: (face, paint) => (
    <>
      <g className="ctxa-flop" style={{ transformOrigin: "-13px -46px" }}>
        <path d="M-13 -48 C-20 -50 -26 -46 -29 -39 C-24 -42 -19 -43 -13 -44 Z" fill={paint("scarf")} />
      </g>
      <g className="ctxa-flop" style={{ transformOrigin: "-13px -45px", animationDelay: "-0.7s" }}>
        <path d="M-13 -46 C-19 -45 -23 -40 -24 -33 C-20 -37 -17 -40 -13 -42 Z" fill={paint("scarf")} />
      </g>
      <Ball paint={paint} role="cloth">
        <path d="M-3 -50.6 Q8 -52.6 19 -50 V-38.6 Q8 -37 -3 -39 Z" fill={paint.flat("skin")} strokeWidth="1" />
        <path d={SASH} fill={paint.flat("scarf")} strokeWidth="0.9" />
      </Ball>
      <circle cx="-13.4" cy="-46" r="2.6" fill={paint("scarf")} />
      <Face face={face} paint={paint} mouth={false} cheeks={false} />
    </>
  ),
  arm: "cloth",
  hand: "skin",
};

const fighter: ToonLook = {
  palette: { ...SKIN, hair: "#3A2A22", top: "#F4F1EA", top2: "#C9C2B2", belt: "#3E8E5A", band: "#E5484D", shoe: "#F0C49E" },
  head: (face, paint) => (
    <>
      <g className="ctxa-flop" style={{ transformOrigin: "-13px -50px" }}>
        <path d="M-13 -51.6 C-20 -53 -25 -49 -27 -42 C-22 -45.4 -18 -46.6 -13 -48 Z" fill={paint("band")} />
      </g>
      <g className="ctxa-flop" style={{ transformOrigin: "1px -60px", animationDelay: "-0.5s" }}>
        <circle cx="1" cy="-63" r="3.8" fill={paint("hair")} />
      </g>
      <Ball paint={paint} ear>
        <Wear paint={paint}>
          <path d="M3 -31.6 L9.4 -24.6 L15 -33.2" fill="none" strokeWidth="1" />
          <path d={SASH} fill={paint.flat("belt")} strokeWidth="0.9" />
          <path d="M9 -22.6 L7.4 -17 M10.6 -22.6 L12.4 -17" fill="none" stroke={paint.flat("belt")} strokeWidth="2" />
        </Wear>
      </Ball>
      <path
        d="M-13.8 -46 C-15 -56 -8 -61 1 -61 C9 -61 15.6 -57 16.4 -50 C12 -53.4 8 -54.6 3 -54.4 C-2 -54.2 -5 -52 -6.4 -49 L-8 -43 L-11 -44.6 Z"
        fill={paint("hair")}
      />
      <path d="M-13.8 -51.4 Q2 -56 16.6 -51.4 L16.4 -48.8 Q2 -53.4 -13.9 -48.8 Z" fill={paint.flat("band")} strokeWidth="0.9" />
      <Face face={face} paint={paint} brow={paint.flat("hair")} />
    </>
  ),
  arm: "top",
  hand: "skin",
};

const ranger: ToonLook = {
  palette: { ...SKIN, hair: "#B5532A", hood: "#7A5C3E", top: "#2F8F83", feather: "#E5484D", quiver: "#8A5A33", gold: "#FFC83D", shoe: "#5A3A22", sole: "#3A2414" },
  head: (face, paint) => (
    <>
      <g className="ctxa-flop" style={{ transformOrigin: "-12px -55px" }}>
        <path d="M-11 -58.6 C-18 -61 -23 -56 -23.6 -49 C-20 -52.6 -16.6 -53 -13 -51 Z" fill={paint("hood")} />
      </g>
      <Ball paint={paint}>
        <Wear paint={paint}>
          <path d={SASH} fill={paint.flat("quiver")} strokeWidth="0.9" />
          <rect x="7" y="-25.4" width="4" height="4.4" rx="1" fill={paint.flat("gold")} strokeWidth="0.7" />
        </Wear>
      </Ball>
      <path
        d="M-3 -51.6 C1 -54.4 9 -55 15.6 -51.6 C14 -49.4 12.4 -48.6 10.6 -49.4 C9.6 -47.8 8 -47.4 6.6 -48.6 C5 -47 3 -47.2 2 -49 C0.6 -47.8 -1.4 -48.6 -3 -51.6 Z"
        fill={paint("hair")}
      />
      <path
        d="M-14.8 -44 C-16.6 -56 -8 -62.8 1 -62.8 C10 -62.8 16.8 -57.6 17.2 -50.6 C11 -54.8 4 -55.2 -1 -52.2 C-4 -50.2 -5.4 -46 -6 -41 L-9.4 -35.6 C-12.4 -37.8 -14.2 -40.8 -14.8 -44 Z"
        fill={paint("hood")}
      />
      <g className="ctxa-flop" style={{ transformOrigin: "6px -60px", animationDelay: "-0.8s" }}>
        <path d="M5.6 -60 C7 -66.4 12.6 -69 15.4 -66.6 C14 -62.6 10 -60 5.6 -60 Z" fill={paint("feather")} />
        <path d="M6.4 -60.4 L13.6 -66" fill="none" strokeWidth="0.7" opacity="0.6" />
      </g>
      <Face face={face} paint={paint} brow={paint.flat("hair")} />
    </>
  ),
  back: (paint) => (
    <g transform="rotate(-16 -18 -24)">
      <path d="M-20.4 -36 V-44 M-17 -36 V-45.6" fill="none" strokeWidth="1.2" />
      <path d="M-22 -43.6 L-20.4 -46.6 L-18.8 -43.6 Z M-18.6 -45.2 L-17 -48.2 L-15.4 -45.2 Z" fill={paint.flat("feather")} strokeWidth="0.7" />
      <rect x="-23" y="-38" width="8.4" height="21" rx="2.4" fill={paint("quiver")} />
      <path d="M-23 -33 H-14.6" fill="none" stroke={paint.flat("gold")} strokeWidth="1.2" />
    </g>
  ),
  arm: "top",
  hand: "skin",
};

const spark: ToonLook = {
  palette: { fur: "#7FB8F2", fur2: "#4E86C9", belly: "#F2F8FF", bolt: "#FFD23D", pink: "#F5A3B5", shoe: "#4E86C9" },
  head: (face, paint) => (
    <>
      <circle cx="11.6" cy="-57.6" r="4.2" fill={paint("fur")} />
      <g className="ctxa-flop" style={{ transformOrigin: "2px -60px" }}>
        <path d="M0 -59.6 L-2.4 -67.4 L0.8 -66.6 L-0.6 -74 L6.4 -64.4 L3.2 -65 L5 -59.6 Z" fill={paint("bolt")} />
      </g>
      <Ball paint={paint} role="fur">
        <path d="M-7 -17 C-10 -30 -1 -36 8 -36 C13 -36 17 -35 19 -33 V-17 Z" fill={paint.flat("belly")} strokeWidth="0.9" />
        <path d="M8.6 -31 L5.6 -26.4 H8.4 L6.8 -22.4 L11.6 -27.6 H8.8 L10.4 -31 Z" fill={paint.flat("bolt")} strokeWidth="0.7" />
      </Ball>
      <circle cx="-8" cy="-57" r="5" fill={paint("fur")} />
      <circle cx="-7.6" cy="-56.8" r="2.4" fill={paint.flat("pink")} stroke="none" />
      <Face face={face} paint={paint} dots brow="none" />
    </>
  ),
  back: (paint) => (
    <g className="ctxa-flop" style={{ transformOrigin: "-15px -12px", animationDelay: "-0.9s" }}>
      <circle cx="-20.6" cy="-13" r="5.4" fill={paint("belly")} />
    </g>
  ),
  arm: "fur",
  hand: "fur",
};

const messi: ToonLook = {
  palette: {
    ...SKIN,
    hair: "#5A3A22",
    beard: "#8C5A34",
    top: "#7CC4F0",
    pants: "#1F2333",
    shoe: "#FF6B35",
    sole: "#FFFFFF",
  },
  head: (face, paint) => (
    <>
      <path d={NAPE} fill={paint("hair")} />
      <Ball paint={paint} ear>
        <Wear paint={paint}>
          <path d="M-9 -32.6 L-5 -32.06 V-17 H-9 Z M-1 -31.78 L3 -31.78 V-17 H-1 Z M7 -32.06 L11 -32.6 V-17 H7 Z" fill={paint.flat("white")} stroke="none" />
        </Wear>
      </Ball>
      <path
        d="M-13.6 -49 C-14.6 -57 -8 -62.6 0 -63.6 C8 -64 15 -59 16 -52 C13 -54.4 9 -56 5 -56 C1 -56 -2 -54 -3 -51 L-4 -46 L-6 -42 L-9 -43 L-12 -40 Z"
        fill={paint("hair")}
      />
      <Face face={face} paint={paint} brow={paint.flat("hair")}>
                <path
          d="M-7 -42 C-8 -36 -3 -32.3 4 -32.3 C10.4 -32.3 14.8 -35.6 15.3 -41 C12.4 -39 10.6 -39.6 8.6 -39.8 C5.6 -40 3.6 -39 2 -37.6 C-1 -38 -4.4 -39.6 -7 -42 Z"
          fill={paint.flat("beard")}
          stroke="none"
          opacity="0.9"
        />
      </Face>
    </>
  ),
};

const einstein: ToonLook = {
  palette: {
    skin: "#F5CDB0",
    skin2: "#DDA587",
    white: "#FFFFFF",
    hair: "#F4F4F8",
    hair2: "#B9BED0",
    top: "#9A7B5B",
    pants: "#4A4E63",
    shoe: "#5A3A22",
    sole: "#3A2414",
    tongue: "#F27B8B",
    case: "#7A4A2B",
    gold: "#FFC83D",
  },
  head: (face, paint) => (
    <>
      <path
        d="M-9 -34 C-16 -33 -21 -38 -19.6 -43 C-24 -46 -24.6 -53 -20 -56 C-21 -62 -15 -66 -10 -64 C-7 -69 1 -69.6 4 -66 C9 -69 16 -66 16.6 -61 C21 -60 23 -55 20.6 -51.6 C23 -49 21 -46 18 -46 L-6 -50 Z"
        fill={paint("hair")}
      />
      <Ball paint={paint} ear>
        <Wear paint={paint}>
          <path d="M4 -32 Q9 -29 14 -33.2 L12.4 -28.6 Q9 -26.6 5.6 -28.2 Z" fill={paint.flat("white")} strokeWidth="0.8" />
          <path d="M9 -26.8 V-17" fill="none" strokeWidth="0.9" opacity="0.5" />
          <circle cx="11.4" cy="-23.4" r="0.9" fill={paint.flat("gold")} stroke="none" />
        </Wear>
      </Ball>
      <path d="M-14 -44 C-15 -52 -10 -60 -3 -62 C2 -63 7 -61 10 -58 C6 -57.6 2 -56 -1 -53 C-3 -50 -4 -47 -5 -44 C-6.4 -41 -8.6 -38 -11.4 -36 C-13 -38.6 -13.8 -41.4 -14 -44 Z" fill={paint("hair")} />
      <Face face={face} paint={paint} brow={paint.flat("hair2")} mouth={false}>
        <circle cx="15" cy="-41" r="2.6" fill={paint("skin")} />
        <path d="M5 -38.6 C8 -40 12 -39.6 14 -38.6 C16 -39.4 17.6 -38.6 18 -37.4 C17.6 -35.4 15 -34.6 12 -34.8 C9 -34.4 6 -35.4 5 -38.6 Z" fill={paint("hair")} />
        {face === "happy" && <path d="M9 -35 H12.4 V-32.6 Q10.7 -30.8 9 -32.6 Z" fill={paint.flat("tongue")} strokeWidth="0.8" />}
      </Face>
    </>
  ),
  arm: "top",
  hand: "skin",
};

const buffett: ToonLook = {
  palette: {
    skin: "#F7CFB4",
    skin2: "#E0A98C",
    white: "#FFFFFF",
    hair: "#E9EAF0",
    hair2: "#B4B9CB",
    glass: "#BFE3F5",
    top: "#2C3A5E",
    tie: "#C9302C",
    pants: "#2C3A5E",
    shoe: "#26262F",
    sole: "#14141B",
    case: "#7A4A2B",
    gold: "#FFC83D",
  },
  head: (face, paint) => (
    <>
      <path d={NAPE} fill={paint("hair")} />
      <Ball paint={paint} ear>
        <Wear paint={paint}>
          <path d="M5.6 -32 Q10 -30.4 15.4 -33.4 L12.8 -17 H8.2 Z" fill={paint.flat("white")} strokeWidth="0.8" />
          <path d="M9.4 -31 L11.8 -31.2 L12.6 -22.6 L10.8 -20.4 L9.2 -22.6 Z" fill={paint.flat("tie")} strokeWidth="0.7" />
        </Wear>
      </Ball>
      <path
        d="M-13.6 -50 C-14.6 -45 -14 -40 -12 -36 C-10 -39 -8 -42 -6.4 -45 L-5 -52 C-2 -55 4 -57 10 -57.4 C12 -57.4 13.4 -56.8 14 -56 C13 -60 9 -63 3 -63.4 C-5 -63.6 -11 -59 -13.6 -50 Z"
        fill={paint("hair")}
      />
      <Face face={face} paint={paint} brow={paint.flat("hair2")}>
                <g fill={paint.flat("glass")} fillOpacity="0.35" strokeWidth="1.1">
          <rect x="1.4" y="-47" width="6.8" height="6.8" rx="2.4" />
          <rect x="8.9" y="-47" width="5.6" height="6.8" rx="2.2" />
          <path d="M1.4 -44.6 L-8 -45.6" fill="none" />
        </g>
      </Face>
    </>
  ),
  arm: "top",
  hand: "skin",
};

export const LOOKS: Record<MascotCharacter, ToonLook> = {
  explorer,
  fox,
  frog,
  robot,
  cat,
  penguin,
  beagle,
  ninja,
  fighter,
  ranger,
  spark,
  messi,
  einstein,
  buffett,
};
