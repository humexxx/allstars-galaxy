import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";

function FieldBars({
  className,
  controlClassName = "h-10",
}: {
  className?: string;
  controlClassName?: string;
}): React.ReactElement {
  return (
    <div className={cn("flex flex-col gap-2", className)}>
      <Skeleton className="h-4 w-24" />
      <Skeleton className={cn("w-full", controlClassName)} />
    </div>
  );
}

function SwitchTile({ className }: { className?: string }): React.ReactElement {
  return (
    <div className={cn("flex items-center justify-between gap-3 rounded-lg border p-3", className)}>
      <div className="flex flex-1 flex-col gap-1">
        <Skeleton className="h-4 w-48" />
        <Skeleton className="h-4 w-full max-w-sm" />
      </div>
      <Skeleton className="h-5 w-9 rounded-full" />
    </div>
  );
}

function SliderBars(): React.ReactElement {
  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-end justify-between">
        <Skeleton className="h-4 w-40" />
        <Skeleton className="h-6 w-12" />
      </div>
      <Skeleton className="h-2 w-full rounded-full" />
      <div className="flex justify-between">
        <Skeleton className="h-4 w-28" />
        <Skeleton className="h-4 w-28" />
      </div>
    </div>
  );
}

/** The plan's Settings form while its code arrives: the same three cards. */
export function PlanFormSkeleton({ hasDebts }: { hasDebts: boolean }): React.ReactElement {
  return (
    <div className="flex w-full max-w-3xl flex-col gap-6">
      <span role="status" className="sr-only">
        Loading plan settings…
      </span>
      <Card>
        <CardHeader>
          <Skeleton className="h-6 w-32" />
        </CardHeader>
        <CardContent>
          <div className="grid gap-4 sm:grid-cols-2">
            <FieldBars className="sm:col-span-2" />
            <FieldBars className="sm:col-span-2" controlClassName="h-16" />
            {Array.from({ length: 4 }, (_, i) => (
              <FieldBars key={i} />
            ))}
            <FieldBars className="sm:col-span-2" controlClassName="h-7 w-44" />
            <SwitchTile className="sm:col-span-2" />
          </div>
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <Skeleton className="h-6 w-40" />
          <Skeleton className="h-4 w-full max-w-lg" />
        </CardHeader>
        {hasDebts && (
          <CardContent className="flex flex-col gap-6">
            <SwitchTile />
            <SliderBars />
          </CardContent>
        )}
      </Card>
      <Card>
        <CardHeader>
          <Skeleton className="h-6 w-28" />
          <Skeleton className="h-4 w-full max-w-lg" />
        </CardHeader>
        <CardContent className="flex flex-col gap-6">
          <SwitchTile />
          <SliderBars />
        </CardContent>
      </Card>
      <div className="flex justify-end gap-2">
        <Skeleton className="h-10 w-24" />
        <Skeleton className="h-10 w-32" />
      </div>
    </div>
  );
}
