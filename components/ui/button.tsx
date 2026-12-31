import * as React from "react"
import { cva, type VariantProps } from "class-variance-authority"
import { Slot } from "radix-ui"

import { cn } from "@/lib/utils"

// `bg-origin-border`: the state layer is a background image, and sized to the
// padding box it would repeat under the 1px border.
const buttonVariants = cva(
  "focus-visible:border-ring focus-visible:ring-ring/50 aria-invalid:ring-destructive/20 dark:aria-invalid:ring-destructive/40 aria-invalid:border-destructive dark:aria-invalid:border-destructive/50 rounded-full border border-transparent bg-origin-border text-sm font-medium focus-visible:ring-[3px] aria-invalid:ring-[3px] [&_svg:not([class*='size-'])]:size-4 inline-flex items-center justify-center whitespace-nowrap transition-[color,background-color,border-color,box-shadow,opacity] disabled:pointer-events-none disabled:opacity-50 [&_svg]:pointer-events-none shrink-0 [&_svg]:shrink-0 outline-none group/button select-none cursor-pointer state-layer",
  {
    variants: {
      variant: {
        default: "bg-primary-fill text-primary-foreground",
        outline: "border-outline/60 text-primary aria-expanded:bg-primary/8",
        // A picker's trigger that stands among fields: a field's corners, edge
        // and focus, not a pill.
        field: "rounded-md border-outline font-normal text-foreground focus-visible:border-primary focus-visible:ring-1 focus-visible:ring-primary",
        secondary: "bg-primary-container text-primary-container-foreground",
        ghost: "aria-expanded:bg-foreground/8",
        destructive: "bg-destructive/10 focus-visible:ring-destructive/20 dark:focus-visible:ring-destructive/40 dark:bg-destructive/20 text-destructive focus-visible:border-destructive/40",
        link: "text-primary underline-offset-4 hover:underline",
      },
      // `sm` and `icon-sm` are a desktop density: on a phone they step up to
      // 36px, the smallest a thumb lands on reliably. The step is `max-sm:`,
      // so a caller's own height still holds on a desktop, as it always did. `xs` and `icon-xs` keep
      // their 24px look (they sit inside a line of text) and on a touch
      // screen reach 36px through an invisible hit area, as `Switch` does.
      size: {
        default: "h-10 gap-2 px-5 in-data-[slot=button-group]:rounded-md has-data-[icon=inline-end]:pr-4 has-data-[icon=inline-start]:pl-4",
        xs: "relative h-6 gap-1 px-2 text-xs in-data-[slot=button-group]:rounded-md has-data-[icon=inline-end]:pr-1.5 has-data-[icon=inline-start]:pl-1.5 [&_svg:not([class*='size-'])]:size-3 pointer-coarse:after:absolute pointer-coarse:after:-inset-y-1.5 pointer-coarse:after:-inset-x-1",
        sm: "h-8 gap-1.5 px-3 in-data-[slot=button-group]:rounded-md has-data-[icon=inline-end]:pr-2.5 has-data-[icon=inline-start]:pl-2.5 max-sm:h-9",
        lg: "h-10 gap-1.5 px-2.5 has-data-[icon=inline-end]:pr-3 has-data-[icon=inline-start]:pl-3",
        icon: "size-10",
        "icon-xs": "relative size-6 in-data-[slot=button-group]:rounded-md [&_svg:not([class*='size-'])]:size-3 pointer-coarse:after:absolute pointer-coarse:after:-inset-1.5",
        "icon-sm": "size-8 in-data-[slot=button-group]:rounded-md max-sm:size-9",
        "icon-lg": "size-10",
      },
    },
    compoundVariants: [{ variant: "field", size: "default", class: "px-3" }],
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  }
)

function Button({
  className,
  variant = "default",
  size = "default",
  asChild = false,
  ...props
}: React.ComponentProps<"button"> &
  VariantProps<typeof buttonVariants> & {
    asChild?: boolean
  }) {
  const Comp = asChild ? Slot.Root : "button"

  return (
    <Comp
      data-slot="button"
      data-variant={variant}
      data-size={size}
      className={cn(buttonVariants({ variant, size, className }))}
      {...props}
    />
  )
}

export { Button, buttonVariants }
