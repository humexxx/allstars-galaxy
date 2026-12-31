"use client";

import dynamic from "next/dynamic";
import { useId, useState, type ComponentType, type ReactElement, type ReactNode } from "react";
import { Sparkles, Wallet, type LucideIcon } from "lucide-react";

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { useWarm } from "@/components/ui/deferred";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Text } from "@/components/ui/typography";
import { FinanceSettings } from "@/components/settings/milestones-form";
import type { AiSettings, AiUsageSummary } from "@/types/ai";
import type { UserPreferences } from "@/types/preferences";
import { useReaderRole } from "@/components/portal/reader-role";
import { useIsBelowLg } from "@/hooks/use-mobile";
import { cn } from "@/lib/utils";

/**
 * Settings, grouped by the part of the app they affect — a System-Settings
 * shape (category rail on the left, one pane on the right) rendered in this
 * app's own vocabulary: shadcn Card, Geist, the standard border/muted tokens.
 *
 * Adding a category means adding one entry here plus its panel component; the
 * layout doesn't change.
 */
type Category = {
  id: string;
  label: string;
  /** One line under the pane title — what this group actually controls. */
  blurb: string;
  icon: LucideIcon;
  /** Tint for the icon chip. Apple leans on per-category colour here. */
  tint: string;
  render?: (preferences: UserPreferences) => ReactNode;
  /** Fetches a pane whose code is not in the page, as its tab is approached. */
  preload?: () => void;
};

const CATEGORIES: Category[] = [
  {
    id: "finance",
    label: "Finance",
    blurb: "Defaults for your plans and projection charts.",
    icon: Wallet,
    tint: "bg-success/10 text-success",
    render: (p) => <FinanceSettings milestones={p.financeMilestones} />,
  },
];

/** Admins only. Its pane needs what the page loads, so the shell adds it. */
const AI_CATEGORY: Category = {
  id: "ai",
  label: "AI",
  blurb: "The assistants' model and effort, their spend and the API key. Admins only.",
  icon: Sparkles,
  tint: "bg-warning/10 text-warning",
};

/** What the AI pane shows; only an admin's page loads it. */
export type AiPaneData = {
  settings: AiSettings;
  usage: AiUsageSummary;
  keyConfigured: boolean;
  today: string;
};

const loadAiPane = () => import("@/components/settings/ai-settings");

function preloadAiPane(): void {
  void loadAiPane().catch(() => undefined);
}

/** The AI pane's rows — model, this month's spend, the key, its expiry — before its code arrives. */
function AiPaneSkeleton(): ReactElement {
  return (
    <div role="status" aria-label="Loading the AI settings" className="flex flex-col gap-4">
      <SkeletonRow control={<Skeleton className="h-9 w-56 rounded-md" />} />
      <SkeletonRow>
        <div className="mt-3 flex flex-col gap-2">
          <div className="flex items-baseline justify-between gap-3">
            <Skeleton className="h-7 w-24 sm:h-8" />
            <Skeleton className="h-4 w-36" />
          </div>
          <Skeleton className="h-2 w-full rounded-full" />
          <Skeleton className="h-4 w-64 max-w-full" />
        </div>
      </SkeletonRow>
      <SkeletonRow control={<Skeleton className="h-5 w-12 rounded-full" />} />
      <SkeletonRow control={<Skeleton className="h-9 w-44 rounded-md" />} />
    </div>
  );
}

function SkeletonRow({ control, children }: { control?: ReactNode; children?: ReactNode }): ReactElement {
  return (
    <div className="border-t pt-4 first:border-t-0 first:pt-0">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="flex min-w-0 max-w-prose flex-1 flex-col gap-0.5">
          <Skeleton className="h-5 w-28" />
          <Skeleton className="h-10 w-full sm:h-5" />
        </div>
        {control && <div className="shrink-0">{control}</div>}
      </div>
      {children}
    </div>
  );
}

function AiPaneFailed(): ReactElement {
  return (
    <Text role="alert" variant="muted">
      Couldn&apos;t load the AI settings. Reload the page and try again.
    </Text>
  );
}

// Admins only, so nobody else downloads it. A failed fetch says so in the
// pane; thrown, it would replace the whole page with its error boundary.
const AiSettingsPane = dynamic<AiPaneData>(
  () =>
    loadAiPane().then(
      (mod): ComponentType<AiPaneData> => mod.AiSettingsPane,
      () => AiPaneFailed
    ),
  { ssr: false, loading: AiPaneSkeleton }
);

export function SettingsShell({
  preferences,
  ai,
}: {
  preferences: UserPreferences;
  /** Present for admins only, and the AI category with it. */
  ai?: AiPaneData | null;
}) {
  const [activeId, setActiveId] = useState(CATEGORIES[0].id);
  useWarm(loadAiPane, Boolean(ai));
  const categories: Category[] = ai
    ? [
        ...CATEGORIES,
        {
          ...AI_CATEGORY,
          render: () => <AiSettingsPane {...ai} />,
          preload: preloadAiPane,
        },
      ]
    : CATEGORIES;

  return (
    <SettingsFrame
      categories={categories}
      activeId={activeId}
      onSelect={setActiveId}
      pane={(c) => c.render?.(preferences)}
    />
  );
}

/**
 * The page while it loads: the rail and the first pane's heading are drawn for
 * real and only the pane's content waits. An admin's rail is there from the
 * start, or the pane would move aside once the page arrived.
 */
export function SettingsLoadingShell({ children }: { children: ReactNode }): ReactElement {
  const isAdmin = useReaderRole() === "admin";
  return (
    <SettingsFrame
      categories={isAdmin ? [...CATEGORIES, AI_CATEGORY] : CATEGORIES}
      activeId={CATEGORIES[0].id}
      pane={(c) => (c.id === CATEGORIES[0].id ? children : null)}
    />
  );
}

function SettingsFrame({
  categories,
  activeId,
  onSelect,
  pane,
}: {
  categories: Category[];
  activeId: string;
  onSelect?: (id: string) => void;
  pane: (category: Category) => ReactNode;
}): ReactElement {
  const isBelowLg = useIsBelowLg();
  // One category has nothing to switch to: no rail, only its pane.
  if (categories.length === 1) return <CategoryCard category={categories[0]}>{pane(categories[0])}</CategoryCard>;
  return (
    // Real tabs: the rail switches a panel in place, it does not navigate, so
    // `aria-current="page"` was the wrong thing to say. A vertical rail from
    // lg up (System Settings); a horizontal scroll rail below that. From `md`
    // the app sidebar already takes 192px, and a second 208px rail beside it
    // left the pane a narrow column with its descriptions six lines deep.
    <Tabs
      value={activeId}
      onValueChange={onSelect}
      orientation={isBelowLg ? "horizontal" : "vertical"}
      className="flex-col gap-4 lg:flex-row lg:items-start lg:gap-6"
    >
      {/* `relative` is load-bearing on the scroller — see the responsive-ui
          skill. */}
      <TabsList
        aria-label="Settings categories"
        className="relative h-auto! w-full flex-row! justify-start gap-1.5 overflow-x-auto rounded-none bg-transparent p-0 pb-1 lg:w-52 lg:shrink-0 lg:flex-col! lg:overflow-visible lg:pb-0"
      >
        {categories.map((c) => {
          const Icon = c.icon;
          return (
            <TabsTrigger
              key={c.id}
              value={c.id}
              onPointerEnter={c.preload}
              onPointerDown={c.preload}
              onFocus={c.preload}
              className="h-auto w-auto! flex-none justify-start gap-2.5 rounded-full px-2.5 py-2 text-left font-medium data-active:font-medium lg:w-full!"
            >
              <span
                className={cn(
                  "flex size-7 shrink-0 items-center justify-center rounded-full",
                  c.tint
                )}
              >
                <Icon />
              </span>
              <span className="truncate">{c.label}</span>
            </TabsTrigger>
          );
        })}
      </TabsList>

      {categories.map((c) => (
        <TabsContent key={c.id} value={c.id} className="w-full min-w-0 lg:flex-1">
          <CategoryCard category={c}>{pane(c)}</CategoryCard>
        </TabsContent>
      ))}
    </Tabs>
  );
}

function CategoryCard({ category, children }: { category: Category; children: ReactNode }): ReactElement {
  return (
    <Card>
      <CardHeader>
        <CardTitle as="h2">{category.label}</CardTitle>
        <CardDescription>{category.blurb}</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">{children}</CardContent>
    </Card>
  );
}

/**
 * One setting inside a pane: label + explanation on the left, its control on
 * the right. Rows are separated by hairlines rather than each being its own
 * card — the grouped-list look, and it keeps a pane readable as one block.
 */
export function SettingRow({
  label,
  description,
  control,
  children,
}: {
  label: string;
  description?: string;
  /** Right-aligned control (switch, button…). Omit for full-width settings. */
  control?: ReactNode;
  /** Content below the row — editors that need the full width. */
  children?: ReactNode;
}): ReactElement {
  const labelId = useId();
  const descriptionId = useId();
  return (
    <div
      role="group"
      aria-labelledby={labelId}
      aria-describedby={description ? descriptionId : undefined}
      className="border-t pt-4 first:border-t-0 first:pt-0"
    >
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="flex min-w-0 max-w-prose flex-1 flex-col gap-0.5">
          <Text id={labelId} weight="medium">
            {label}
          </Text>
          {description && (
            <Text id={descriptionId} variant="small">
              {description}
            </Text>
          )}
        </div>
        {control && <div className="shrink-0">{control}</div>}
      </div>
      {children && <div className="mt-3">{children}</div>}
    </div>
  );
}
