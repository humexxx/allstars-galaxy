import { Card, CardContent, CardHeader } from "@/components/ui/card"
import { Skeleton } from "@/components/ui/skeleton"
import { PageHeaderSkeleton } from "@/components/skeletons/page-header-skeleton"
import { cn } from "@/lib/utils"

/**
 * Mirrors the new-plan `PlanForm`: one card of basics. Debt acceleration and
 * Auto-invest are on the plan's Settings, not here.
 *
 * Keep the fields in sync with `components/finance/plan-form.tsx`, or the
 * page lurches on hydration.
 */
function FieldPair({
  className,
  controlClassName = "h-10",
}: {
  className?: string
  controlClassName?: string
}) {
  return (
    <div className={cn("flex flex-col gap-2", className)}>
      <Skeleton className="h-4 w-24" />
      <Skeleton className={cn("w-full", controlClassName)} />
    </div>
  )
}

/** A label + description on the left, a switch on the right, in a tile. */
function ToggleRow({ className }: { className?: string }) {
  return (
    <div
      className={cn(
        "flex items-center justify-between gap-3 rounded-lg border p-3",
        className
      )}
    >
      <div className="flex flex-1 flex-col gap-1">
        <Skeleton className="h-4 w-48" />
        <Skeleton className="h-4 w-full max-w-sm" />
      </div>
      <Skeleton className="h-5 w-9 rounded-full" />
    </div>
  )
}

function FormCard({
  children,
  titleWidth,
}: {
  children: React.ReactNode
  titleWidth: string
}) {
  return (
    <Card>
      <CardHeader>
        <Skeleton className={cn("h-6", titleWidth)} />
      </CardHeader>
      <CardContent className="flex flex-col gap-6">{children}</CardContent>
    </Card>
  )
}

export default function NewPlanLoading() {
  return (
    <section className="flex flex-col gap-6">
      <span role="status" className="sr-only">
        Loading…
      </span>
      <div className="max-md:hidden">
        <PageHeaderSkeleton descriptionWidth="w-96" />
      </div>

      {/* Plan basics — two-column grid of name, description, dates, savings… */}
      <FormCard titleWidth="w-28">
        <div className="grid gap-4 sm:grid-cols-2">
          <FieldPair className="sm:col-span-2" />
          <FieldPair className="sm:col-span-2" controlClassName="h-16" />
          {Array.from({ length: 4 }).map((_, i) => (
            <FieldPair key={i} />
          ))}
          <FieldPair className="sm:col-span-2" controlClassName="h-7 w-44" />
          <ToggleRow className="sm:col-span-2" />
          <FieldPair className="sm:col-span-2" controlClassName="h-9 w-24" />
        </div>
      </FormCard>

      <Skeleton className="h-4 w-full max-w-lg" />

      <div className="flex justify-end gap-2">
        <Skeleton className="h-10 w-24" />
        <Skeleton className="h-10 w-28" />
      </div>
    </section>
  )
}
