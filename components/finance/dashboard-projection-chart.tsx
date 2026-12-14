"use client";

import dynamic from "next/dynamic";
import type { ComponentProps } from "react";

import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";

import type { ProjectionChart as ProjectionChartType } from "./projection-chart";

// The chart and recharts with it, out of the dashboard's first script: the
// chart draws nothing until it can measure itself in the browser, so the
// other cards no longer wait for it to hydrate.
const ProjectionChart = dynamic(() => import("./projection-chart").then((mod) => mod.ProjectionChart), {
  ssr: false,
  loading: () => <Skeleton className="size-full" />,
});

type DashboardProjectionChartProps = ComponentProps<typeof ProjectionChartType> & { heightClass: string };

export function DashboardProjectionChart(props: DashboardProjectionChartProps) {
  return (
    // The wrapper holds the chart's place at its own height while it loads.
    <div className={cn("w-full", props.heightClass)}>
      <ProjectionChart {...props} heightClass="aspect-auto h-full" />
    </div>
  );
}
