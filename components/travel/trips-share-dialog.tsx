"use client";

import { useEffect, useState } from "react";
import dynamic from "next/dynamic";
import { toast } from "sonner";

import { getTripsToShareAction, type TripsToShare } from "@/app/actions/trip-share-bundle";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";
import { Text } from "@/components/ui/typography";
import { bundleTitle } from "@/lib/travel/share-bundle";

/** Fetched ahead when trips start being picked, so Share finds it ready. */
export const preloadTripsShare = (): Promise<unknown> => import("./trips-share-body");

// The form, the message builder and the QR encoder: behind the shell, which
// draws the same skeleton while they and the trips arrive.
const TripsShare = dynamic(() => import("./trips-share-body").then((m) => m.TripsShare), {
  loading: () => <TripsShareSkeleton />,
});

/** The dialog's inside as it will be: who, the two tabs, the fields, a link's row. */
function TripsShareSkeleton(): React.ReactElement {
  return (
    <div className="flex min-w-0 flex-col gap-4" role="status" aria-label="Loading the trips">
      <div className="flex flex-col gap-1.5">
        <Skeleton className="h-4 w-24" />
        <Skeleton className="h-10 w-full sm:h-9" />
      </div>
      <Skeleton className="h-10 w-44 rounded-full" />
      <div className="flex flex-col gap-1.5">
        <Skeleton className="h-4 w-16" />
        <Skeleton className="h-10 w-full sm:h-9" />
      </div>
      <div className="flex flex-col gap-1.5">
        <Skeleton className="h-4 w-28" />
        <Skeleton className="h-10 w-full sm:h-9" />
      </div>
      <Skeleton className="h-4 w-4/5" />
      <Skeleton className="h-24 w-full" />
    </div>
  );
}

/**
 * Several trips, shared in one go: one link that opens all of them, or one
 * message with each. The trips are read when the dialog opens — the list
 * behind it holds a card's worth of each, and a message needs the bookings —
 * and the dialog is on screen from the press, shaped like what is coming.
 */
export function TripsShareDialog({
  tripIds,
  open,
  onOpenChange,
}: {
  tripIds: string[];
  open: boolean;
  onOpenChange: (open: boolean) => void;
}): React.ReactElement {
  const [loaded, setLoaded] = useState<{ ids: string; data: TripsToShare | null } | null>(null);
  const ids = tripIds.join(",");

  useEffect(() => {
    if (!open) return;
    let live = true;
    getTripsToShareAction(ids.split(",")).then(
      (res) => {
        if (!live) return;
        if (!res.success) toast.error(res.error);
        setLoaded({ ids, data: res.success ? res.data : null });
      },
      () => live && setLoaded({ ids, data: null })
    );
    return () => {
      live = false;
    };
  }, [open, ids]);

  // An answer for another selection is not this one's.
  const current = loaded && loaded.ids === ids ? loaded : null;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Share {tripIds.length} trips</DialogTitle>
          <DialogDescription>
            {current?.data
              ? `${bundleTitle(current.data.trips.map((trip) => trip.title))}, together: one link that opens them all, or one message to paste into a chat.`
              : "One link that opens them all, or one message to paste into a chat."}
          </DialogDescription>
        </DialogHeader>
        {current === null ? (
          <TripsShareSkeleton />
        ) : current.data === null || current.data.trips.length < 2 ? (
          <Text variant="muted" role="alert">
            These trips could not be read. Close this and try again.
          </Text>
        ) : (
          <TripsShare key={ids} data={current.data} />
        )}
      </DialogContent>
    </Dialog>
  );
}
