"use client";

import { useId, useState, type ReactElement, type ReactNode } from "react";
import { Palette, Sparkles, Wallet, type LucideIcon } from "lucide-react";

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Text } from "@/components/ui/typography";
import { AppearanceSettings } from "@/components/settings/preferences-form";
import { FinanceSettings } from "@/components/settings/milestones-form";
import { AiSettingsPane } from "@/components/settings/ai-settings";
import type { AiSettings, AiUsageSummary } from "@/types/ai";
import type { UserPreferences } from "@/types/preferences";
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
  render: (preferences: UserPreferences) => ReactNode;
};

const CATEGORIES: Category[] = [
  {
    id: "appearance",
    label: "Appearance",
    blurb: "How the portal looks and feels.",
    icon: Palette,
    tint: "bg-primary/10 text-primary",
    render: (p) => <AppearanceSettings preferences={p} />,
  },
  {
    id: "finance",
    label: "Finance",
    blurb: "Defaults for your plans and projection charts.",
    icon: Wallet,
    tint: "bg-success/10 text-success",
    render: (p) => <FinanceSettings milestones={p.financeMilestones} />,
  },
];

/** What the AI pane shows; only an admin's page loads it. */
export type AiPaneData = {
  settings: AiSettings;
  usage: AiUsageSummary;
  keyConfigured: boolean;
  today: string;
};

export function SettingsShell({
  preferences,
  ai,
}: {
  preferences: UserPreferences;
  /** Present for admins only, and the AI category with it. */
  ai?: AiPaneData | null;
}) {
  const [activeId, setActiveId] = useState(CATEGORIES[0].id);
  const categories: Category[] = ai
    ? [
        ...CATEGORIES,
        {
          id: "ai",
          label: "AI",
          blurb: "The assistants' model and effort, their spend and the API key. Admins only.",
          icon: Sparkles,
          tint: "bg-warning/10 text-warning",
          render: () => <AiSettingsPane {...ai} />,
        },
      ]
    : CATEGORIES;

  return (
    <SettingsFrame
      categories={categories}
      activeId={activeId}
      onSelect={setActiveId}
      pane={(c) => c.render(preferences)}
    />
  );
}

/**
 * The page while it loads: the rail and the first pane's heading are the same
 * for everyone, so they are drawn for real and only the pane's content waits.
 * The AI category joins the rail for an admin once the page knows who reads.
 */
export function SettingsLoadingShell({ children }: { children: ReactNode }): ReactElement {
  return (
    <SettingsFrame
      categories={CATEGORIES}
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
          <Card>
            <CardHeader>
              <CardTitle as="h2">{c.label}</CardTitle>
              <CardDescription>{c.blurb}</CardDescription>
            </CardHeader>
            <CardContent className="flex flex-col gap-4">{pane(c)}</CardContent>
          </Card>
        </TabsContent>
      ))}
    </Tabs>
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
