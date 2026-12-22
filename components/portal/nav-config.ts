/**
 * Single source of truth for the authenticated portal's navigation.
 *
 * The sidebar (`app-sidebar`), the header's horizontal nav (`app-header`) and
 * the ⌘K command menu (`command-menu`) all derive their items from `PORTAL_NAV`
 * so the three surfaces never drift apart. Topology mirrors the shadcn docs
 * site: a standalone "home" link at the top, then one labelled section per
 * product area.
 */

import {
  AppWindow,
  ArrowLeftRight,
  CandlestickChart,
  ChartSpline,
  Flame,
  Kanban,
  Lightbulb,
  LayoutDashboard,
  PieChart,
  Plug,
  Plane,
  Route,
  MonitorPlay,
  Trophy,
  Users,
  type LucideIcon,
} from "lucide-react";

import { moduleOfPath, type AppModule } from "@/lib/access/modules";
import type { UserRole } from "@/types/user";

export type NavLeaf = {
  title: string;
  url: string;
  icon: LucideIcon;
  /** The word the phone's tab dock has room for, where the title is too long. */
  short?: string;
  /** Renders disabled ("Coming soon") wherever it's shown. */
  disabled?: boolean;
};

export type NavSection = {
  /** Section heading. Undefined → standalone, ungrouped link (the dashboard). */
  label?: string;
  items: NavLeaf[];
  /** Whole section is a "Coming soon" placeholder. */
  disabled?: boolean;
  /** Section is only visible to admins (and hidden while impersonating). */
  adminOnly?: boolean;
};

export const PORTAL_NAV: NavSection[] = [
  {
    items: [{ title: "Dashboard", url: "/portal", icon: LayoutDashboard }],
  },
  {
    label: "Finance",
    items: [
      { title: "Plans", url: "/portal/finance/plans", icon: ChartSpline },
      { title: "Portfolio", url: "/portal/finance/portfolio", icon: PieChart },
      { title: "Trading Journal", short: "Journal", url: "/portal/finance/trading", icon: CandlestickChart },
    ],
  },
  {
    label: "Productivity",
    items: [
      { title: "Board", url: "/portal/productivity/board", icon: Kanban },
      { title: "Road Paths", short: "Paths", url: "/portal/productivity/road-paths", icon: Route },
    ],
  },
  {
    label: "Entertainment",
    items: [
      { title: "Travel Planner", short: "Travel", url: "/portal/entertainment/travel-planner", icon: Plane },
      { title: "Sports", url: "/portal/entertainment/sports", icon: Trophy },
      { title: "Videos", url: "/portal/entertainment/videos", icon: MonitorPlay },
    ],
  },
  {
    label: "Wellness",
    items: [{ title: "Calories", url: "/portal/wellness/calories", icon: Flame }],
  },
  {
    label: "Services",
    items: [{ title: "Integrations", short: "Apps", url: "/portal/integrations", icon: Plug }],
  },
  {
    label: "Admin",
    adminOnly: true,
    items: [
      { title: "More apps", url: "/portal/more-apps", icon: AppWindow },
      { title: "Users", url: "/portal/admin/users", icon: Users },
      { title: "Transactions", short: "Moves", url: "/portal/admin/transactions", icon: ArrowLeftRight },
      { title: "Suggestions", url: "/portal/admin/integration-requests", icon: Lightbulb },
    ],
  },
];

function adminAllowed(role: UserRole | undefined, isImpersonating: boolean): boolean {
  return role === "admin" && !isImpersonating;
}

/**
 * The sections a given session may see — admin-only sections are dropped for
 * non-admins and while impersonating (so the active session never appears
 * privileged on someone else's behalf). A page whose module an admin turned
 * off for the account is left out, and a section with no page left goes with
 * it: a greyed-out entry was a door the account could see and never open.
 * What the app offers is on the public Modules page. Disabled ("Coming soon")
 * sections are kept; consumers decide whether to render them.
 */
export function visibleSections(
  role: UserRole | undefined,
  isImpersonating = false,
  disabledModules: readonly AppModule[] = []
): NavSection[] {
  return PORTAL_NAV.filter((section) => !section.adminOnly || adminAllowed(role, isImpersonating))
    .map((section) => ({
      ...section,
      items: section.items.filter((item) => {
        const owner = moduleOfPath(item.url);
        return !(owner && disabledModules.includes(owner));
      }),
    }))
    .filter((section) => section.items.length > 0);
}

/**
 * Active state for a sidebar leaf link. The dashboard root matches exactly so it
 * doesn't light up on every sub-route; every other link also matches its
 * sub-routes — e.g. `/portal/finance/plans` stays active on `/portal/finance/plans/[id]`.
 */
export function isNavLeafActive(pathname: string, url: string): boolean {
  if (url === "/portal") return pathname === "/portal";
  return pathname === url || pathname.startsWith(`${url}/`);
}

export type MenuGroup = { label?: string; items: NavLeaf[] };

/**
 * The phone menu's grid: every page an account may open in one unlabelled run,
 * then the admin pages under their own label. One section per area was taller
 * than the sheet, and it cut off at a row's edge, so the pages below it
 * (Calories, Integrations) looked like they were missing.
 */
export function menuGroups(sections: readonly NavSection[]): MenuGroup[] {
  const leaves = (list: readonly NavSection[]): NavLeaf[] =>
    list.flatMap((section) => section.items.map((item) => (section.disabled ? { ...item, disabled: true } : item)));
  const pages = leaves(sections.filter((section) => !section.adminOnly));
  const admin = sections.filter((section) => section.adminOnly);
  return [
    ...(pages.length > 0 ? [{ items: pages }] : []),
    ...admin.map((section) => ({ label: section.label, items: leaves([section]) })),
  ];
}

/** How many pages the phone's dock shows between Home and Menu. */
export const DOCK_SLOTS = 3;

/**
 * The pages the phone's dock offers between Home and Menu: the pages of the
 * area the reader is in, so what sits beside the current page is one tap of
 * the thumb away, then the first page of each other area to fill the row.
 */
export function dockItems(sections: readonly NavSection[], pathname: string): NavLeaf[] {
  const open = sections.filter((section) => section.label && !section.disabled);
  const usable = (item: NavLeaf): boolean => !item.disabled;
  const area = open.find((section) => section.items.some((item) => isNavLeafActive(pathname, item.url)));
  const fill = open.filter((section) => !section.adminOnly).flatMap((section) => section.items.filter(usable).slice(0, 1));
  const seen = new Set<string>();
  return [...(area?.items.filter(usable) ?? []), ...fill]
    .filter((item) => (seen.has(item.url) ? false : (seen.add(item.url), true)))
    .slice(0, DOCK_SLOTS);
}
