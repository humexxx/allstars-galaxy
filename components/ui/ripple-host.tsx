"use client";

import { useEffect } from "react";

const TARGET = ".state-layer";
const FRAMES = [
  { "--ripple-size": "0%", "--ripple-ink": "16%" },
  { "--ripple-ink": "14%", offset: 0.6 },
  { "--ripple-size": "200%", "--ripple-ink": "0%" },
];

/**
 * Starts the press ripple of every `state-layer` control from the point that
 * was pressed. One listener for the whole app: the drawing is CSS
 * (`state-layer` in globals.css), this only says where. Without it, or under
 * reduced motion, a press is the plain 12% layer.
 */
export function RippleHost(): null {
  useEffect(() => {
    const running = new WeakMap<Element, Animation>();
    const still = window.matchMedia("(prefers-reduced-motion: reduce)");

    const onPress = (event: PointerEvent): void => {
      if (event.button !== 0 || still.matches || !(event.target instanceof Element)) return;
      const control = event.target.closest<HTMLElement>(TARGET);
      if (!control || control.matches(":disabled, [aria-disabled=true]")) return;
      const box = control.getBoundingClientRect();
      control.style.setProperty("--ripple-x", `${event.clientX - box.left}px`);
      control.style.setProperty("--ripple-y", `${event.clientY - box.top}px`);
      running.get(control)?.cancel();
      control.setAttribute("data-ripple", "");
      // Script-run rather than a CSS `animation`, which would replace the
      // control's own entrance and never end on one that hides when pressed.
      const ripple = control.animate(FRAMES, { duration: 450, easing: "cubic-bezier(0.2, 0, 0, 1)" });
      running.set(control, ripple);
      ripple.onfinish = () => {
        running.delete(control);
        control.removeAttribute("data-ripple");
      };
    };

    document.addEventListener("pointerdown", onPress);
    return () => document.removeEventListener("pointerdown", onPress);
  }, []);
  return null;
}
