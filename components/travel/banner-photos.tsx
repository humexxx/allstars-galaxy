"use client";

import { useEffect, useRef, useState } from "react";

import { usePrefersReducedMotion } from "@/hooks/use-prefers-reduced-motion";
import type { BannerSlide } from "@/lib/travel/banner-slides";
import { cn } from "@/lib/utils";

import { TripPhoto } from "./trip-photo";

const TURN_MS = 5000;

/** Spread on the banner: the photos stay put while a mouse or the focus is on it. */
export type BannerHold = {
  onPointerEnter: (event: { pointerType: string }) => void;
  onPointerLeave: () => void;
  onFocus: (event: { target: EventTarget | null }) => void;
  onBlur: () => void;
};

/**
 * Which slide is showing. One every five seconds, and a slide picked by hand
 * gets its full five before the next. Holds still under reduced motion.
 *
 * While a proposal marks some slides, only those take turns: the banner is
 * there to show what would change, not the photos that stay.
 */
export function useBannerCarousel(slides: BannerSlide[]): {
  index: number;
  show: (i: number) => void;
  hold: BannerHold;
} {
  const reduced = usePrefersReducedMotion();
  const [chosen, setChosen] = useState(0);
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const held = hovered || focused;
  const marked = slides.flatMap((s, i) => (s.mark ? [i] : []));
  const turns = marked.length > 0 ? marked : slides.map((_, i) => i);
  // A slide can disappear under the index (a photo removed): fall back.
  const index = turns.includes(chosen) ? chosen : (turns[0] ?? 0);
  const order = turns.join(",");

  useEffect(() => {
    const ring = order ? order.split(",").map(Number) : [];
    if (reduced || held || ring.length < 2) return;
    const next = ring[(ring.indexOf(index) + 1) % ring.length];
    // A tab nobody is looking at keeps its photo: the turn waits for the reader.
    let timer: ReturnType<typeof setTimeout> | undefined;
    const arm = (): void => {
      clearTimeout(timer);
      if (document.visibilityState !== "hidden") timer = setTimeout(() => setChosen(next), TURN_MS);
    };
    arm();
    document.addEventListener("visibilitychange", arm);
    return () => {
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", arm);
    };
  }, [index, order, reduced, held]);

  const [hold] = useState<BannerHold>(() => ({
    onPointerEnter: (event) => {
      if (event.pointerType === "mouse") setHovered(true);
    },
    onPointerLeave: () => setHovered(false),
    // Keyboard focus only: a click leaves focus on the button it pressed,
    // and the banner stayed still long after the pointer had left.
    onFocus: (event) => {
      if (event.target instanceof Element && event.target.matches(":focus-visible")) setFocused(true);
    },
    onBlur: () => setFocused(false),
  }));

  return { index, show: setChosen, hold };
}

/**
 * The photographs, stacked, crossfading into one another. Fills its
 * (relative) parent and sits under whatever is drawn after it.
 */
export function BannerSlides({ slides, index }: { slides: BannerSlide[]; index: number }) {
  return slides.map((slide, i) => (
    <div
      key={slide.id}
      aria-hidden={i !== index}
      className={cn(
        "absolute inset-0 transition-opacity duration-1000 ease-in-out",
        i === index ? "opacity-100" : "opacity-0",
        slide.mark === "remove" && "grayscale"
      )}
    >
      <TripPhoto
        src={slide.url}
        alt={slide.alt}
        priority={i === 0}
        sizes="(max-width: 1024px) 100vw, 1024px"
        fallback="none"
      />
    </div>
  ));
}

/**
 * One dot per photo along the banner's bottom edge, the current one drawn
 * long. Inside the banner's bottom padding, so it never runs into the dates;
 * under a finger each one answers over a taller area than it draws.
 */
export function BannerDots({
  slides,
  index,
  onShow,
}: {
  slides: BannerSlide[];
  index: number;
  onShow: (i: number) => void;
}) {
  if (slides.length < 2) return null;
  return (
    <div className="pointer-events-none absolute inset-x-0 bottom-1 z-10 flex justify-center">
      {slides.map((slide, i) => (
        <button
          key={slide.id}
          type="button"
          onClick={() => onShow(i)}
          aria-label={`Photo ${i + 1} of ${slides.length}`}
          aria-current={i === index}
          className="pointer-events-auto relative flex h-3 items-center px-1 pointer-coarse:after:absolute pointer-coarse:after:inset-x-0 pointer-coarse:after:-top-3 pointer-coarse:after:-bottom-1"
        >
          <span
            className={cn(
              "h-1.5 rounded-full shadow-sm transition-[width,background-color] duration-300",
              i === index ? "w-4 bg-white" : "w-1.5 bg-white/50 hover:bg-white/80",
              slide.mark && (slide.mark === "remove" ? "ring-2 ring-destructive" : "ring-2 ring-primary")
            )}
          />
        </button>
      ))}
    </div>
  );
}

/**
 * Slides and dots together, for a banner with nothing else to say about them.
 * With `holdParent` the element they sit in holds the turn while it is hovered
 * or focused: a server-rendered banner has no handlers of its own to spread.
 */
export function BannerPhotos({ slides, holdParent = false }: { slides: BannerSlide[]; holdParent?: boolean }) {
  const { index, show, hold } = useBannerCarousel(slides);
  const anchor = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    const parent = holdParent ? anchor.current?.parentElement : null;
    if (!parent) return;
    const enter = (event: PointerEvent): void => hold.onPointerEnter(event);
    parent.addEventListener("pointerenter", enter);
    parent.addEventListener("pointerleave", hold.onPointerLeave);
    const focus = (event: FocusEvent): void => hold.onFocus(event);
    parent.addEventListener("focusin", focus);
    parent.addEventListener("focusout", hold.onBlur);
    return () => {
      parent.removeEventListener("pointerenter", enter);
      parent.removeEventListener("pointerleave", hold.onPointerLeave);
      parent.removeEventListener("focusin", focus);
      parent.removeEventListener("focusout", hold.onBlur);
    };
  }, [holdParent, hold]);

  return (
    <>
      {holdParent && <span ref={anchor} hidden />}
      <BannerSlides slides={slides} index={index} />
      <BannerDots slides={slides} index={index} onShow={show} />
    </>
  );
}
