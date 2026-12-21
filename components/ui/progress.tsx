"use client"

import * as React from "react"
import { Progress as ProgressPrimitive } from "radix-ui"

import { useDrawOnView } from "@/components/ui/use-draw-on-view"
import { cn } from "@/lib/utils"

/**
 * A meter on the charts' clock: it fills from empty once it is on screen
 * (`chart-fill`, held below the fold), then a new value moves it in the
 * charts' short beat. Under reduced motion it is simply drawn.
 * `indicatorClassName` colours the fill (a warning past a limit, say).
 */
function Progress({
  className,
  indicatorClassName,
  value,
  ...props
}: React.ComponentProps<typeof ProgressPrimitive.Root> & { indicatorClassName?: string }) {
  const { ref, waiting } = useDrawOnView<HTMLDivElement>(0.6)
  return (
    <ProgressPrimitive.Root
      ref={ref}
      data-slot="progress"
      data-draw={waiting ? "wait" : undefined}
      className={cn(
        "bg-muted h-1.5 rounded-full relative flex w-full items-center overflow-x-hidden",
        className
      )}
      {...props}
    >
      <ProgressPrimitive.Indicator
        data-slot="progress-indicator"
        className={cn(
          "bg-primary size-full flex-1 chart-fill transition-transform duration-420 ease-(--ease-emphasized) motion-reduce:transition-none",
          indicatorClassName
        )}
        style={{ transform: `translateX(-${100 - Math.min(100, Math.max(0, value || 0))}%)` }}
      />
    </ProgressPrimitive.Root>
  )
}

export { Progress }
