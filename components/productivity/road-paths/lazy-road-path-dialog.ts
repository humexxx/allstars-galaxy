import { deferred } from "@/components/ui/deferred";

/** The road path form, with zod and react-hook-form behind it: fetched apart from the page. */
export const loadRoadPathDialog = () => import("./road-path-dialog");

export const RoadPathDialog = deferred(() =>
  loadRoadPathDialog().then((mod) => mod.RoadPathDialog)
);
