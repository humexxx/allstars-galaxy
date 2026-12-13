"use client";

import { useState } from "react";
import { Check } from "lucide-react";

import { cn } from "@/lib/utils";

type TaskCheckProps = {
  done: boolean;
  onToggle: () => void;
  /** What ticking it does, named for a screen reader: "Finish Gym". */
  label: string;
  disabled?: boolean;
  className?: string;
};

/**
 * The round check that finishes a task where it is listed, without dragging
 * it to Done. The tick pops only when it has just been ticked here: a page of
 * finished tasks does not animate on load.
 */
export function TaskCheck({ done, onToggle, label, disabled, className }: TaskCheckProps): React.ReactElement {
  const [justTicked, setJustTicked] = useState(false);
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={done}
      aria-label={label}
      disabled={disabled}
      onClick={() => {
        setJustTicked(!done);
        onToggle();
      }}
      className={cn(
        "relative grid size-5 shrink-0 place-items-center rounded-full border-2 outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring/50 disabled:opacity-60 pointer-coarse:after:absolute pointer-coarse:after:-inset-2.5",
        done
          ? "border-success bg-success text-success-foreground"
          : "border-muted-foreground/40 text-transparent hover:border-success hover:text-success",
        className
      )}
    >
      <Check className={cn("size-3", done && justTicked && "chart-pop")} strokeWidth={3.5} aria-hidden="true" />
    </button>
  );
}
