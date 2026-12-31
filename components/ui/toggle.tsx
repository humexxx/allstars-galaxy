"use client"

import * as React from "react"
import { cva, type VariantProps } from "class-variance-authority"
import { Toggle as TogglePrimitive } from "radix-ui"

import { cn } from "@/lib/utils"

const toggleVariants = cva(
  "inline-flex items-center justify-center gap-1.5 rounded-full text-sm font-medium whitespace-nowrap transition-[color,box-shadow,background-color] outline-none hover:text-foreground focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:pointer-events-none disabled:opacity-50 aria-invalid:border-destructive aria-invalid:ring-destructive/20  [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4 cursor-pointer select-none state-layer text-muted-foreground",
  {
    variants: {
      variant: {
        default:
          "bg-transparent data-[state=on]:bg-primary-container data-[state=on]:text-primary-container-foreground",
        outline:
          "rounded-md border border-outline/60 data-[state=on]:border-transparent data-[state=on]:bg-primary-container data-[state=on]:text-primary-container-foreground",
      },
      size: {
        default: "h-8 min-w-8 px-2.5",
        // Desktop density; a phone gets 32px chips (in a group they
        // answer over 40px, see `ToggleGroupItem`).
        sm: "h-7 min-w-7 px-2 text-xs max-sm:h-8 max-sm:min-w-8",
        lg: "h-10 min-w-10 px-3",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  }
)

function Toggle({
  className,
  variant,
  size,
  ...props
}: React.ComponentProps<typeof TogglePrimitive.Root> &
  VariantProps<typeof toggleVariants>) {
  return (
    <TogglePrimitive.Root
      data-slot="toggle"
      className={cn(toggleVariants({ variant, size, className }))}
      {...props}
    />
  )
}

export { Toggle, toggleVariants }
