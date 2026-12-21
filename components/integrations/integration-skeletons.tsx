import { Card, CardContent, CardFooter, CardHeader } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";

/** The barbershop booking card: service, barber and day, then the grid of times. */
export function BookingCardSkeleton(): React.ReactElement {
  return (
    <Card aria-hidden="true">
      <CardHeader>
        <Skeleton className="h-5 w-48" />
        <Skeleton className="h-4 w-40" />
      </CardHeader>
      <CardContent className="flex flex-col gap-6">
        <Skeleton className="h-9 w-full" />
        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          <Skeleton className="h-9 w-full" />
          <Skeleton className="h-9 w-full md:col-span-2" />
        </div>
        <div className="grid grid-cols-3 gap-2 sm:grid-cols-5 lg:grid-cols-6">
          {Array.from({ length: 12 }).map((_, i) => (
            <Skeleton key={i} className="h-9 w-full" />
          ))}
        </div>
        <Skeleton className="h-9 w-full" />
      </CardContent>
      <CardFooter className="justify-end">
        <Skeleton className="h-9 w-32" />
      </CardFooter>
    </Card>
  );
}

/** The food order card: the item rows, where it goes and how it is paid, then the actions. */
export function FoodOrderCardSkeleton(): React.ReactElement {
  return (
    <Card aria-hidden="true">
      <CardHeader>
        <Skeleton className="h-5 w-40" />
        <Skeleton className="h-4 w-72 max-w-full" />
      </CardHeader>
      <CardContent className="flex flex-col gap-6">
        <div className="flex flex-col divide-y">
          {Array.from({ length: 2 }).map((_, i) => (
            <div key={i} className="flex items-center gap-3 py-2">
              <Skeleton className="size-4" />
              <div className="flex flex-1 flex-col gap-1.5">
                <Skeleton className="h-4 w-40" />
                <Skeleton className="h-3 w-28" />
              </div>
              <Skeleton className="h-4 w-20" />
            </div>
          ))}
        </div>
        <Skeleton className="h-px w-full" />
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div className="flex flex-col gap-1.5">
            <Skeleton className="h-4 w-20" />
            <Skeleton className="h-4 w-56" />
          </div>
          <div className="flex flex-col gap-1.5">
            <Skeleton className="h-4 w-10" />
            <Skeleton className="h-4 w-32" />
          </div>
        </div>
      </CardContent>
      <CardFooter className="gap-3">
        <Skeleton className="h-9 w-20" />
        <Skeleton className="mr-auto h-9 w-36" />
        <Skeleton className="h-9 w-32" />
      </CardFooter>
    </Card>
  );
}

/** The account card beside either one. */
export function AccountCardSkeleton(): React.ReactElement {
  return (
    <Card aria-hidden="true">
      <CardHeader>
        <Skeleton className="h-5 w-32" />
        <Skeleton className="h-4 w-full" />
      </CardHeader>
      <CardContent>
        <Skeleton className="h-5 w-48" />
      </CardContent>
      <CardFooter className="gap-2">
        <Skeleton className="h-8 w-32" />
        <Skeleton className="h-8 w-28" />
        <Skeleton className="ml-auto h-8 w-24" />
      </CardFooter>
    </Card>
  );
}

/** A side-column card while its provider answers: a title, a line, and a body that can fill the rest. */
export function SideCardSkeleton({ grow = false }: { grow?: boolean }): React.ReactElement {
  return (
    <Card aria-hidden="true" data-skeleton-wave className={grow ? "flex-1" : undefined}>
      <CardHeader>
        <Skeleton className="h-6 w-28" />
        <Skeleton className="h-5 w-48 max-w-full" />
      </CardHeader>
      <CardContent className={grow ? "flex flex-1 flex-col" : undefined}>
        <Skeleton className={grow ? "min-h-56 flex-1 rounded-xl" : "h-24 rounded-lg"} />
      </CardContent>
    </Card>
  );
}
