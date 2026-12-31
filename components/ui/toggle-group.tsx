"use client"

import * as React from "react"
import { type VariantProps } from "class-variance-authority"
import { Check } from "lucide-react"
import { ToggleGroup as ToggleGroupPrimitive } from "radix-ui"

import { toggleVariants } from "@/components/ui/toggle"
import { cn } from "@/lib/utils"

const ToggleGroupContext = React.createContext<
  VariantProps<typeof toggleVariants>
>({
  size: "default",
  variant: "default",
})

/**
 * A segmented control. The default variant is a grey track with the selected
 * segment in the tonal blue (`--primary-container`), the same look as `TabsList`, so a view switcher reads identically whether or not it
 * owns tab panels. Use `Tabs` when each option reveals its own panel; use
 * this when the options change *how* one thing is shown (range, view, unit).
 * `outline` is a row of filter chips: a chosen one is tonal and
 * ticked, unless it has nothing written on it (a colour swatch).
 */
function ToggleGroup({
  className,
  variant,
  size,
  children,
  ...props
}: React.ComponentProps<typeof ToggleGroupPrimitive.Root> &
  VariantProps<typeof toggleVariants>) {
  return (
    <ToggleGroupPrimitive.Root
      data-slot="toggle-group"
      data-variant={variant}
      data-size={size}
      className={cn(
        "group/toggle-group inline-flex w-fit items-center",
        variant === "outline"
          ? "flex-wrap gap-2"
          : cn(
              // Same track as TabsList: grey rail, tonal selected segment.
              "rounded-full bg-muted p-0.75",
              // `sm` is a desktop density: a phone gets the default track,
              // whose 34px segments a thumb can hit (26px ones it missed).
              size === "sm" ? "h-8 max-sm:h-10" : size === "lg" ? "h-11" : "h-10"
            ),
        className
      )}
      {...props}
    >
      <ToggleGroupContext.Provider value={{ variant, size }}>
        {children}
      </ToggleGroupContext.Provider>
    </ToggleGroupPrimitive.Root>
  )
}

function ToggleGroupItem({
  className,
  children,
  variant,
  size,
  ...props
}: React.ComponentProps<typeof ToggleGroupPrimitive.Item> &
  VariantProps<typeof toggleVariants>) {
  const context = React.useContext(ToggleGroupContext)

  return (
    <ToggleGroupPrimitive.Item
      data-slot="toggle-group-item"
      data-variant={context.variant || variant}
      data-size={context.size || size}
      className={cn(
        toggleVariants({
          variant: context.variant || variant,
          size: context.size || size,
        }),
        "shrink-0 focus:z-10 focus-visible:z-10",
        // Segments share the track evenly but never below their own label
        // (`min-w-0` clipped "Calendar" beside "List"); chips keep their
        // natural width so a row of them wraps instead of overlapping.
        // On a touch screen a segment also answers in the track's own
        // padding above and below it, so the whole 40px rail is the target.
        (context.variant ?? variant ?? "default") === "default"
          ? "relative h-full min-w-fit flex-1 max-sm:h-full max-sm:min-w-fit pointer-coarse:after:absolute pointer-coarse:after:inset-x-0 pointer-coarse:after:-inset-y-0.75"
          : // A chip keeps its drawn size and answers 4px above and below it on a
            // touch screen: wrapped rows, 8px apart, meet without overlapping.
            "group/chip relative flex-none pointer-coarse:after:absolute pointer-coarse:after:inset-x-0 pointer-coarse:after:-inset-y-1",
        className
      )}
      {...props}
    >
      {(context.variant ?? variant) === "outline" && children && (
        <Check aria-hidden className="-ml-0.5 hidden group-data-[state=on]/chip:block" />
      )}
      {children}
    </ToggleGroupPrimitive.Item>
  )
}

export { ToggleGroup, ToggleGroupItem }
