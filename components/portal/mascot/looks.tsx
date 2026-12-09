/**
 * Who the hero can be drawn as. Every character stands on the same rig, so
 * every scene plays unchanged, and differs in what is painted on it: a head, a
 * palette, and whatever it wears or carries on its back.
 */
import type { ReactElement } from "react";

import type { MascotCharacter } from "@/types/preferences";

import { Face, Skull, type Paint, type ToonLook } from "./toon";

const SKIN = { skin: "#FFD9B8", skin2: "#EFAE85", white: "#FFFFFF" } as const;

const collar = (paint: Paint, role: string): ReactElement => (
  <path d="M-5 -32 Q1 -27.4 7.6 -31.4 L6.6 -28.6 Q1 -25.6 -4.6 -28.8 Z" fill={paint.flat(role)} strokeWidth="0.9" />
);

const belt = (paint: Paint, role: string): ReactElement => (
  <path d="M-9.85 -18.6 H8.8 L8.65 -15.4 H-9.9 Z" fill={paint.flat(role)} strokeWidth="0.8" />
);

const nose = null;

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
  },
  head: (face, paint) => (
    <>
      <path
        d="M-13.6 -50 C-16.4 -44 -15 -37 -11.6 -33.2 C-10.8 -35.6 -9.8 -37.2 -8.6 -38.4 C-7.8 -36.4 -6.8 -35.2 -5.6 -34.4 C-5.2 -38 -4.6 -41 -3.2 -45 L-3 -52 Z"
        fill={paint("hair")}
      />
      <Skull paint={paint} />
      <path
        d="M-13 -51 C-14.6 -46 -14.2 -41 -12.6 -37.4 C-11.6 -39.6 -10.4 -41.4 -8.8 -42.6 C-8.2 -40.6 -7.4 -39.4 -6.2 -38.6 C-5.8 -41.4 -5 -43.6 -3.6 -45.6 C-2.6 -47.6 0 -49.4 1.6 -49.8 C2.4 -48.6 3 -47.4 3.4 -45.8 C5 -46.8 6.2 -48.2 7 -50 C8 -49.4 8.8 -48.4 9.4 -47.2 C11.4 -48 13 -49.6 14 -51.6 L10 -56 L-6 -56 Z"
        fill={paint("hair")}
      />
      <Face face={face} paint={paint} brow={paint.flat("hair")}>
        {nose}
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
  torso: (paint) => (
    <>
      <path d="M-9.7 -23.6 H8.9 L8.8 -21.4 H-9.8 Z" fill={paint.flat("white")} stroke="none" />
      <path d="M3.6 -32 V-11.6" fill="none" strokeWidth="0.9" opacity="0.55" />
      <path d="M-5 -32 Q1 -27.4 7.6 -31.4 L6.6 -28.6 Q1 -25.6 -4.6 -28.8 Z" fill={paint.flat("white")} strokeWidth="0.9" />
    </>
  ),
  back: (paint) => (
    <>
      <rect x="-18.4" y="-31.4" width="11.6" height="16.8" rx="4.4" fill={paint("pack")} />
      <path d="M-18.2 -25.4 Q-12.6 -22.6 -7 -25.4" fill="none" strokeWidth="0.9" opacity="0.6" />
      <rect x="-14" y="-25" width="2.8" height="3.6" rx="0.8" fill={paint.flat("gold")} strokeWidth="0.7" />
    </>
  ),
  cuff: (paint) => <rect x="-3.6" y="-19.6" width="5.6" height="2.2" rx="1" fill={paint.flat("white")} stroke="none" opacity="0.9" />,
};


const link: ToonLook = {
  palette: {
    ...SKIN,
    hair: "#F4CC4E",
    hat: "#4FAE4F",
    top: "#4FAE4F",
    under: "#F4F1E4",
    shoe: "#8A5A33",
    glove: "#8A5A33",
    belt: "#6A4222",
    gold: "#FFC83D",
    shield: "#3B62C4",
    steel: "#C9CDD8",
    eye: "#2F7FD6",
    sole: "#5A371C",
  },
  head: (face, paint) => (
    <>
      <g className="ctxa-flop" style={{ transformOrigin: "-13px -53px" }}>
        <path d="M-12 -58 C-20 -63 -28 -55 -31.5 -42 C-25.5 -48 -19 -50.4 -13 -49 Z" fill={paint("hat")} />
      </g>
      <path d={NAPE} fill={paint("hair")} />
      <Skull paint={paint} />
      <path d="M-8 -46.4 L-19 -51.4 L-9 -39.6 Z" fill={paint("skin")} />
      <path
        d="M-6 -57 L15.5 -53 C15.4 -50.6 14.6 -48.6 13.4 -47.4 C12.4 -49.4 11.4 -50.4 10.2 -51 C9.6 -48.6 8.6 -46.8 7 -45.6 C6.4 -47.8 5.6 -49.4 4.4 -50.6 C3.6 -47.6 2.4 -45.4 0.4 -43.6 C0 -41 -1 -38.4 -3 -37 L-3.4 -50 Z"
        fill={paint("hair")}
      />
      <Face face={face} paint={paint} iris="eye" brow={paint.flat("belt")}>
        {nose}
      </Face>
      <path d="M-14 -49.6 C-15 -60 -7 -65.4 1 -65.2 C9 -65 16 -60 16.6 -52 C9 -55 -5 -55 -14 -49.6 Z" fill={paint("hat")} />
      <path d="M-14 -49.6 C-5 -55 9 -55 16.6 -52 L16.4 -54.8 C9 -57.8 -5 -57.8 -14.1 -52.6 Z" fill="#000" opacity="0.2" stroke="none" />
    </>
  ),
  torso: (paint) => (
    <>
      {belt(paint, "belt")}
      <rect x="3.6" y="-19" width="3.4" height="4" rx="0.8" fill={paint.flat("gold")} strokeWidth="0.7" />
      {collar(paint, "under")}
    </>
  ),
  back: (paint) => (
    <>
      <rect x="-15.4" y="-43" width="3" height="11" rx="1.2" fill={paint("shield")} />
      <rect x="-17.6" y="-36" width="7.4" height="2.4" rx="1" fill={paint.flat("gold")} strokeWidth="0.7" />
      <path d="M-21.4 -33.4 H-6.8 V-22 Q-6.8 -15 -14.1 -10.8 Q-21.4 -15 -21.4 -22 Z" fill={paint("steel")} />
      <path d="M-19.4 -31.4 H-8.8 V-22.4 Q-8.8 -16.6 -14.1 -13.4 Q-19.4 -16.6 -19.4 -22.4 Z" fill={paint("shield")} strokeWidth="0.7" />
      <path d="M-14.1 -29.6 L-10.6 -24 H-17.6 Z" fill={paint.flat("gold")} strokeWidth="0.6" />
    </>
  ),
  forearm: "under",
  hand: "glove",
  thigh: "under",
  shin: "shoe",
};

const YELLOW = "#FFD93D";

const pikachu: ToonLook = {
  palette: {
    skin: YELLOW,
    top: YELLOW,
    pants: YELLOW,
    shoe: YELLOW,
    sole: "#E5AE1B",
    cheek: "#E8483F",
    brown: "#9A5F2C",
    white: "#FFFFFF",
  },
  head: (face, paint) => (
    <>
      <g className="ctxa-flop" style={{ transformOrigin: "8px -58px", animationDelay: "-0.7s" }}>
        <path d="M4 -59 C6 -66 10 -74 14.6 -79.4 C15.6 -72 14.6 -63 12.5 -56 Z" fill={paint("skin")} />
        <path d="M14.6 -79.4 C12.6 -76.8 10.8 -73.8 9.4 -70.6 L14.8 -69.6 C15.2 -73 15.2 -76.4 14.6 -79.4 Z" fill={paint.ink} />
      </g>
      <g className="ctxa-flop" style={{ transformOrigin: "-6px -57px" }}>
        <path d="M-9 -55 C-14 -62 -19 -70 -20.6 -77.4 C-13 -73 -6 -66 -2 -59 Z" fill={paint("skin")} />
        <path d="M-20.6 -77.4 C-17.6 -75.6 -14.8 -73.2 -12.2 -70.4 L-16.6 -67.8 C-18.4 -71 -19.8 -74.2 -20.6 -77.4 Z" fill={paint.ink} />
      </g>
      <ellipse cx="1" cy="-46" rx="14.6" ry="13.6" fill={paint("skin")} />
      <Face face={face} paint={paint} dots mouth={false} brow="none">
        <circle cx="1.4" cy="-38.6" r="3.2" fill={paint.flat("cheek")} strokeWidth="0.8" />
        <path d="M8.4 -41 L9.4 -40.4 L8.4 -39.9 Z" fill={paint.ink} strokeWidth="0.6" />
        {face === "happy" ? (
          <path d="M5.6 -38.6 Q7.4 -37.2 8.6 -38.6 Q9.8 -37.2 11.6 -38.6 Q8.6 -33.4 5.6 -38.6 Z" fill={paint.flat("cheek")} strokeWidth="0.9" />
        ) : (
          <path d="M5.8 -38.4 Q7.4 -37 8.6 -38.4 Q9.8 -37 11.4 -38.4" fill="none" strokeWidth="1" />
        )}
      </Face>
    </>
  ),
  torso: (paint) => (
    <path d="M-9.7 -27 Q-7 -26 -5 -27.2 M-9.8 -22.4 Q-7 -21.4 -5 -22.6" fill="none" stroke={paint.flat("brown")} strokeWidth="1.6" />
  ),
  back: (paint) => (
    <>
      <g className="ctxa-flop" style={{ transformOrigin: "-9px -18px", animationDelay: "-1.2s" }}>
        <path d="M-9 -16.4 L-17 -18.6 L-14.4 -25 L-23 -27 L-19 -34 L-32 -38 L-27 -49.4 L-13 -43 L-16 -34.4 L-9.6 -32 L-12 -25 L-8 -23 Z" fill={paint("skin")} />
        <path d="M-9 -16.4 L-17 -18.6 L-15.6 -22 L-8.4 -20 Z" fill={paint.flat("brown")} strokeWidth="0.8" />
      </g>
    </>
  ),
};

const mario: ToonLook = {
  palette: {
    ...SKIN,
    hair: "#5A331C",
    stache: "#2B1B12",
    hat: "#E0352B",
    top: "#E0352B",
    bib: "#2F5BD6",
    pants: "#2F5BD6",
    shoe: "#7A4A2B",
    sole: "#4A2A16",
    glove: "#FFFFFF",
    gold: "#FFC83D",
  },
  head: (face, paint) => (
    <>
      <path d={NAPE} fill={paint("hair")} />
      <Skull paint={paint} />
      <path d="M-13 -51 C-14.6 -46 -14 -41 -12 -37 C-10.6 -39.6 -9 -42 -7.4 -44 L-6 -52 Z" fill={paint("hair")} />
      <Face face={face} paint={paint} brow={paint.flat("stache")} mouth={false}>
        <circle cx="15.4" cy="-40" r="3.6" fill={paint("skin")} />
        <path d="M5.6 -38 C8 -39.4 11.4 -38 13 -37 C15 -38 17.4 -38 19 -37.4 C19 -34.6 16.4 -33 13 -33 C10 -32.6 6.6 -33.6 5.6 -38 Z" fill={paint("stache")} />
        {face === "happy" && <path d="M8.6 -33.6 Q11.4 -30.6 14 -33.4 Z" fill="#7A2A3A" strokeWidth="0.8" />}
      </Face>
      <path d="M-13.8 -49.6 C-14.6 -60 -6 -65.6 2 -65.2 C10 -64.8 16 -59.4 16.2 -51.6 C9 -54.2 -5 -54.2 -13.8 -49.6 Z" fill={paint("hat")} />
      <path d="M10 -55.4 C16 -57.4 24 -55.8 26.4 -51.6 C27 -49.6 23.4 -49 20 -49.6 C16 -50.2 13 -51 10.4 -51.6 Z" fill={paint("hat")} />
      <circle cx="8" cy="-59.4" r="3.9" fill="#fff" strokeWidth="0.9" />
      <path d="M6 -57.6 V-61 L8 -59 L10 -61 V-57.6" fill="none" stroke={paint.flat("hat")} strokeWidth="1.2" />
      <path d="M-9.6 -58 Q-7 -62.6 -2 -63.6" fill="none" stroke="#fff" strokeWidth="1.2" opacity="0.35" />
    </>
  ),
  torso: (paint) => (
    <>
      <path d="M-9.9 -24.4 H8.95 L8.6 -15 C8.6 -12.6 6.6 -11.4 4 -11.4 H-5 C-8 -11.4 -9.9 -12.6 -9.9 -15 Z" fill={paint("bib")} strokeWidth="0.9" />
      <path d="M-7.6 -31.4 H-4.6 V-24 H-7.6 Z M1.6 -32 H4.6 V-24 H1.6 Z" fill={paint.flat("bib")} strokeWidth="0.8" />
      <circle cx="-6.1" cy="-23.6" r="1.3" fill={paint.flat("gold")} strokeWidth="0.6" />
      <circle cx="3.1" cy="-23.6" r="1.3" fill={paint.flat("gold")} strokeWidth="0.6" />
    </>
  ),
  back: (paint) => <g className="ctxa-flop" style={{ transformOrigin: "-7px -30px" }}>
        <path d="M-6.6 -31 C-12 -30.6 -18 -24 -22.4 -11 C-18 -13.6 -13 -14.6 -7 -17.6 Z" fill={paint("gold")} />
      </g>,
  hand: "glove",
};

const goku: ToonLook = {
  palette: {
    ...SKIN,
    hair: "#2B2838",
    top: "#F07A1A",
    under: "#2B4FBF",
    pants: "#F07A1A",
    shoe: "#2B4FBF",
    sole: "#1E3A94",
    gold: "#FFC83D",
    pole: "#D64545",
  },
  head: (face, paint) => (
    <>
      <path
        d="M-13 -40 L-22 -37 L-17 -45 L-27 -48 L-18 -53 L-26 -62 L-14 -60 L-15 -72 L-5 -64 L0 -76 L5 -64.5 L13 -72 L12 -61 L20 -62 L15.5 -53 Z"
        fill={paint("hair")}
      />
      <Skull paint={paint} />
      <path
        d="M-14 -44 C-14.6 -52 -10 -60 -3 -62 C5 -63 13 -60 16 -52 L12.5 -49.5 L10.5 -54 L8 -48.5 L4.5 -54 L1.5 -48 L-1.5 -53 L-3 -44 L-6 -38 L-10 -34 L-13.5 -39 Z"
        fill={paint("hair")}
      />
      <Face face={face} paint={paint}>
        {nose}
      </Face>
    </>
  ),
  torso: (paint) => (
    <>
      {belt(paint, "under")}
      <path d="M4.4 -18.6 H7.4 L7.2 -13 H4.6 Z" fill={paint.flat("under")} strokeWidth="0.8" />
      {collar(paint, "under")}
    </>
  ),
  back: (paint) => <path d="M-24.4 -13.6 L-21.4 -12.6 L-7 -44.4 L-10 -45.6 Z" fill={paint("pole")} />,
  cuff: (paint) => <rect x="-3.6" y="-19.8" width="5.6" height="2.6" rx="1" fill={paint.flat("under")} stroke="none" />,
  forearm: "skin",
  shin: "shoe",
};

const naruto: ToonLook = {
  palette: {
    ...SKIN,
    hair: "#FFD23F",
    eye: "#2F7FD6",
    band: "#34529E",
    steel: "#C9CDD8",
    top: "#F58220",
    blue: "#2F56B8",
    pants: "#F58220",
    shoe: "#2F56B8",
    sole: "#213F8C",
    scroll: "#EDE6CC",
    red: "#D64545",
  },
  head: (face, paint) => (
    <>
      <g className="ctxa-flop" style={{ transformOrigin: "-13px -50px" }}>
        <path d="M-13 -52 C-19 -52 -25 -48 -27.4 -43.6 L-24 -42.6 C-21 -46 -17 -47.6 -13 -48 Z" fill={paint("band")} />
      </g>
      <g className="ctxa-flop" style={{ transformOrigin: "-13px -49px", animationDelay: "-0.5s" }}>
        <path d="M-13 -50 C-18 -48 -21 -44 -22.4 -38.6 L-19 -38.6 C-18 -42.4 -16 -45.4 -13 -47 Z" fill={paint("band")} />
      </g>
      <path d="M-13.5 -48 L-22 -52 L-16 -56 L-22 -64 L-12 -61 L-11 -71 L-3 -64 L2 -73 L6 -64 L14 -70 L13 -60 L20 -60 L15 -53 Z" fill={paint("hair")} />
      <Skull paint={paint} />
      <path d="M-14 -46 C-14.6 -52 -10 -59 -5 -61 L8 -61 L15.5 -56 V-53 H-3 L-4 -46 L-6 -41 L-9 -43.5 L-11 -38 L-13.5 -42 Z" fill={paint("hair")} />
      <Face face={face} paint={paint} iris="eye" brow={paint.flat("band")}>
        {nose}
        <path d="M-1 -41.6 H3 M-1.4 -39.6 H2.8 M-0.8 -37.6 H3" fill="none" strokeWidth="0.8" opacity="0.75" />
      </Face>
      <path d="M-13.9 -50 C-5 -54.6 9 -55 16.2 -51.6 L16 -56.2 C9 -59.6 -5 -59.2 -13.9 -54.6 Z" fill={paint("band")} />
      <rect x="4" y="-57.6" width="9.6" height="4.6" rx="1.2" fill={paint("steel")} strokeWidth="0.8" />
      <path d="M7.6 -55.6 q1.4 -1.4 2.4 0 q-1 1.4 -2.4 0 Z" fill="none" strokeWidth="0.7" />
    </>
  ),
  torso: (paint) => (
    <>
      <path d="M-9.5 -26.4 C-9 -30.6 -6 -32.2 0 -32.2 C5.6 -32.2 8.6 -30.6 9 -26.4 Z" fill={paint.flat("blue")} strokeWidth="0.8" />
      <path d="M3.6 -26.4 V-11.6" fill="none" strokeWidth="0.9" opacity="0.55" />
      {collar(paint, "white")}
    </>
  ),
  back: (paint) => (
    <>
      <rect x="-19.8" y="-28.8" width="13" height="12.4" rx="3" fill={paint("scroll")} />
      <rect x="-15" y="-28.8" width="3.2" height="12.4" fill={paint.flat("red")} strokeWidth="0.7" />
    </>
  ),
  cuff: (paint) => <rect x="-3.6" y="-19.4" width="5.6" height="2.2" rx="1" fill={paint.flat("blue")} stroke="none" />,
};

const messi: ToonLook = {
  palette: {
    ...SKIN,
    hair: "#5A3A22",
    beard: "#8C5A34",
    top: "#7CC4F0",
    pants: "#1F2333",
    sock: "#FFFFFF",
    shoe: "#FF6B35",
    ball: "#FFFFFF",
  },
  head: (face, paint) => (
    <>
      <path d={NAPE} fill={paint("hair")} />
      <Skull paint={paint} />
      <path
        d="M-13.6 -49 C-14.6 -57 -8 -62.6 0 -63.6 C8 -64 15 -59 16 -52 C13 -54.4 9 -56 5 -56 C1 -56 -2 -54 -3 -51 L-4 -46 L-6 -42 L-9 -43 L-12 -40 Z"
        fill={paint("hair")}
      />
      <Face face={face} paint={paint} brow={paint.flat("hair")}>
        {nose}
        <path
          d="M-7 -42 C-8 -36 -3 -32.3 4 -32.3 C10.4 -32.3 14.8 -35.6 15.3 -41 C12.4 -39 10.6 -39.6 8.6 -39.8 C5.6 -40 3.6 -39 2 -37.6 C-1 -38 -4.4 -39.6 -7 -42 Z"
          fill={paint.flat("beard")}
          stroke="none"
          opacity="0.9"
        />
      </Face>
    </>
  ),
  torso: (paint) => (
    <>
      <path d="M-7.4 -31 H-4.4 V-11.5 H-7.4 Z M-1.4 -32.1 H1.6 V-11.5 H-1.4 Z M4.6 -31.4 H7.4 V-12.2 H4.6 Z" fill={paint.flat("white")} stroke="none" />
      {collar(paint, "white")}
    </>
  ),
  back: (paint) => (
    <>
      <circle cx="-14.4" cy="-22" r="6.4" fill={paint("ball")} />
      <path d="M-14.4 -25 l2.6 1.9 l-1 3 h-3.2 l-1 -3 Z" fill={paint.ink} stroke="none" />
      <path d="M-14.4 -25 V-28.2 M-11.8 -23.1 L-8.8 -24 M-12.8 -20.1 L-10.8 -17.4 M-16 -20.1 L-18 -17.4 M-17 -23.1 L-20 -24" fill="none" strokeWidth="0.8" />
    </>
  ),
  forearm: "skin",
  shin: "sock",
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
      <Skull paint={paint} />
      <path d="M-14 -44 C-15 -52 -10 -60 -3 -62 C2 -63 7 -61 10 -58 C6 -57.6 2 -56 -1 -53 C-3 -50 -4 -47 -5 -44 C-6.4 -41 -8.6 -38 -11.4 -36 C-13 -38.6 -13.8 -41.4 -14 -44 Z" fill={paint("hair")} />
      <Face face={face} paint={paint} brow={paint.flat("hair2")} mouth={false}>
        <circle cx="15" cy="-41" r="2.6" fill={paint("skin")} />
        <path d="M5 -38.6 C8 -40 12 -39.6 14 -38.6 C16 -39.4 17.6 -38.6 18 -37.4 C17.6 -35.4 15 -34.6 12 -34.8 C9 -34.4 6 -35.4 5 -38.6 Z" fill={paint("hair")} />
        {face === "happy" && <path d="M9 -35 H12.4 V-32.6 Q10.7 -30.8 9 -32.6 Z" fill={paint.flat("tongue")} strokeWidth="0.8" />}
      </Face>
    </>
  ),
  torso: (paint) => (
    <>
      <path d="M3.6 -29 V-11.6" fill="none" strokeWidth="0.9" opacity="0.5" />
      {collar(paint, "white")}
    </>
  ),
  back: (paint) => (
    <>
      <rect x="-18.4" y="-29.4" width="11.6" height="14.8" rx="3" fill={paint("case")} />
      <rect x="-13.8" y="-24.4" width="2.4" height="3.2" rx="0.7" fill={paint.flat("gold")} strokeWidth="0.7" />
    </>
  ),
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
      <Skull paint={paint} />
      <path
        d="M-13.6 -50 C-14.6 -45 -14 -40 -12 -36 C-10 -39 -8 -42 -6.4 -45 L-5 -52 C-2 -55 4 -57 10 -57.4 C12 -57.4 13.4 -56.8 14 -56 C13 -60 9 -63 3 -63.4 C-5 -63.6 -11 -59 -13.6 -50 Z"
        fill={paint("hair")}
      />
      <Face face={face} paint={paint} brow={paint.flat("hair2")}>
        {nose}
        <g fill={paint.flat("glass")} fillOpacity="0.35" strokeWidth="1.1">
          <rect x="1.4" y="-47" width="6.8" height="6.8" rx="2.4" />
          <rect x="8.9" y="-47" width="5.6" height="6.8" rx="2.2" />
          <path d="M1.4 -44.6 L-8 -45.6" fill="none" />
        </g>
      </Face>
    </>
  ),
  torso: (paint) => (
    <>
      <path d="M1 -31.8 Q5 -32.2 8.4 -29 L8.8 -21 L5.4 -21 Z" fill={paint.flat("white")} strokeWidth="0.8" />
      <path d="M5.6 -30.4 L7.4 -29.4 L7.6 -21.4 L6.6 -19.6 L5.6 -21.4 Z" fill={paint.flat("tie")} strokeWidth="0.7" />
      <path d="M1 -31.8 L5.4 -21 L3.4 -11.6" fill="none" strokeWidth="0.9" opacity="0.6" />
    </>
  ),
  back: (paint) => (
    <>
      <rect x="-18" y="-28.6" width="6" height="5" rx="1.6" fill="none" strokeWidth="1.6" />
      <rect x="-21.4" y="-25.6" width="12.6" height="10.8" rx="2" fill={paint("case")} />
      <rect x="-16.4" y="-22.6" width="2.6" height="2" rx="0.6" fill={paint.flat("gold")} strokeWidth="0.6" />
    </>
  ),
  cuff: (paint) => <rect x="-3.6" y="-18.6" width="5.6" height="1.6" rx="0.8" fill={paint.flat("white")} stroke="none" />,
};

export const LOOKS: Record<MascotCharacter, ToonLook> = {
  explorer,
  link,
  pikachu,
  mario,
  goku,
  naruto,
  messi,
  einstein,
  buffett,
};
