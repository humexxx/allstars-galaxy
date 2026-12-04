import { cn } from "@/lib/utils"

function Skeleton({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="skeleton"
      aria-hidden="true"
      // In a dialog the surface is `popover`, which in the dark theme IS
      // `muted`: a skeleton there was the colour of what it sat on, and the
      // dialog read as empty while it loaded.
      className={cn(
        "rounded-md bg-muted motion-safe:animate-pulse in-data-[slot=dialog-content]:bg-foreground/10",
        className
      )}
      {...props}
    />
  )
}

export { Skeleton }
