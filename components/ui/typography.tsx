/**
 * Typography primitives for Allstars Galaxy.
 *
 * Source of truth for the type system: docs/TYPOGRAPHY.md
 * Keep variants here in sync with the scale documented there.
 */
import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { Slot } from "radix-ui";

import { cn } from "@/lib/utils";

// Responsive, mobile-first scale: the base class is the MOBILE size, `sm:`
// (≥640px, where the portal switches to its multi-column layouts) restores the
// desktop size. Each level drops exactly one step on mobile so dense phone
// screens don't feel oversized. Desktop sizes are unchanged from before. Keep
// the docs/TYPOGRAPHY.md scale table in sync with these classes.
const headingVariants = cva("text-foreground text-balance", {
  variants: {
    level: {
      // Rank comes from size, not weight: the page title is large and regular,
      // everything else medium, nothing bold. Keep in sync with the weight
      // column in docs/TYPOGRAPHY.md.
      display: "text-4xl font-medium tracking-tight sm:text-5xl lg:text-6xl",
      // Long names that open a page (a trip, an article): one step smaller
      // than h1 on phones so a two-line name still fits the hero.
      hero: "text-2xl font-medium tracking-tight sm:text-4xl",
      // The portal's page title, one style on every page: a default header,
      // a compact one, a sport's name, the dashboard's greeting. Two steps
      // over a card's title, which is how it outranks it.
      title: "text-xl font-normal tracking-tight sm:text-3xl",
      h1: "text-3xl font-medium tracking-tight sm:text-4xl",
      h2: "text-2xl font-medium tracking-tight sm:text-3xl",
      h3: "text-xl font-medium tracking-tight sm:text-2xl",
      h4: "text-lg font-medium tracking-tight sm:text-xl",
      h5: "text-base font-medium tracking-tight sm:text-lg",
      h6: "text-sm font-medium tracking-tight sm:text-base",
    },
  },
  defaultVariants: {
    level: "h2",
  },
});

type HeadingTag = "h1" | "h2" | "h3" | "h4" | "h5" | "h6" | "p" | "span" | "div";

type HeadingProps = React.HTMLAttributes<HTMLHeadingElement> &
  VariantProps<typeof headingVariants> & {
    as?: HeadingTag;
    asChild?: boolean;
  };

function Heading({
  className,
  level = "h2",
  as,
  asChild = false,
  ...props
}: HeadingProps) {
  const Comp = asChild
    ? Slot.Root
    : ((as ?? defaultTagForLevel(level)) as HeadingTag);

  return (
    <Comp
      data-slot="heading"
      data-level={level}
      className={cn(headingVariants({ level, className }))}
      {...props}
    />
  );
}

function defaultTagForLevel(level: HeadingProps["level"]): HeadingTag {
  switch (level) {
    case "display":
    case "hero":
      return "h1";
    case "title":
    case "h1":
      return "h1";
    case "h2":
      return "h2";
    case "h3":
      return "h3";
    case "h4":
      return "h4";
    case "h5":
      return "h5";
    case "h6":
      return "h6";
    default:
      return "h2";
  }
}

const textVariants = cva("", {
  variants: {
    variant: {
      // Mobile-first lead. Sizes match the docs/TYPOGRAPHY.md Text table.
      lead: "text-lg text-muted-foreground sm:text-xl",
      "body-lg": "text-base leading-7 text-foreground",
      // Portal default. 14px (text-sm) — the de-facto body size used across the
      // app — not text-base. Keep in sync with docs/TYPOGRAPHY.md.
      body: "text-sm leading-6 text-foreground",
      muted: "text-sm text-muted-foreground",
      small: "text-xs text-muted-foreground",
    },
    weight: {
      normal: "font-normal",
      medium: "font-medium",
      semibold: "font-semibold",
      bold: "font-bold",
    },
  },
  defaultVariants: {
    variant: "body",
  },
});

type TextProps = React.HTMLAttributes<HTMLElement> &
  VariantProps<typeof textVariants> & {
    as?: "p" | "span" | "div" | "label";
    asChild?: boolean;
  };

function Text({
  className,
  variant,
  weight,
  as = "p",
  asChild = false,
  ...props
}: TextProps) {
  const Comp = asChild ? Slot.Root : as;
  return (
    <Comp
      data-slot="text"
      data-variant={variant ?? "body"}
      className={cn(textVariants({ variant, weight, className }))}
      {...props}
    />
  );
}

const eyebrowVariants = cva(
  "font-medium text-muted-foreground",
  {
    variants: {
      size: {
        default: "text-xs",
        // Kept for its callers: sentence case does not read at 10px, so the
        // dense step is the same 12px.
        sm: "text-xs",
      },
    },
    defaultVariants: { size: "default" },
  },
);

type EyebrowProps = React.HTMLAttributes<HTMLElement> &
  VariantProps<typeof eyebrowVariants> & {
    as?: "p" | "span" | "div";
    asChild?: boolean;
  };

function Eyebrow({
  className,
  size,
  as = "span",
  asChild = false,
  ...props
}: EyebrowProps) {
  const Comp = asChild ? Slot.Root : as;
  return (
    <Comp
      data-slot="eyebrow"
      className={cn(eyebrowVariants({ size }), className)}
      {...props}
    />
  );
}

type CodeProps = React.HTMLAttributes<HTMLElement> & {
  asChild?: boolean;
};

function Code({ className, asChild = false, ...props }: CodeProps) {
  const Comp = asChild ? Slot.Root : "code";
  return (
    <Comp
      data-slot="code"
      className={cn(
        "relative rounded bg-muted px-1.25 py-0.75 font-mono text-sm font-semibold tabular-nums text-foreground",
        className,
      )}
      {...props}
    />
  );
}

type MonoProps = React.HTMLAttributes<HTMLElement> & {
  as?: "span" | "div" | "p";
  asChild?: boolean;
};

/** Figures: the UI face with every digit one width, so columns line up. */
function Mono({ className, as = "span", asChild = false, ...props }: MonoProps) {
  const Comp = asChild ? Slot.Root : as;
  return (
    <Comp
      data-slot="mono"
      className={cn("tabular-nums", className)}
      {...props}
    />
  );
}

export {
  Heading,
  Text,
  Eyebrow,
  Code,
  Mono,
  headingVariants,
  textVariants,
};
