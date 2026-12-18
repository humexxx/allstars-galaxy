import type { LucideIcon } from "lucide-react";
import {
  ChartCandlestick,
  HeartPulse,
  Kanban,
  MonitorPlay,
  Plane,
  Plug,
  Target,
  TrendingUp,
  Trophy,
  Wallet,
} from "lucide-react";

export type LandingArea = "Finance" | "Productivity" | "Entertainment" | "Wellness" | "Automation";

export type LandingModule = {
  /** The portal nav section it lives under. */
  area: LandingArea;
  /** The portal nav's own name for it — what the strip and the footer show. */
  name: string;
  /** The card heading, which has room to say more than the nav does. */
  title: string;
  description: string;
  /** What it does, in three short lines: the public Modules page lists them. */
  highlights: string[];
  icon: LucideIcon;
} & ({ status: "live"; href: string } | { status: "soon" });

export type LiveLandingModule = Extract<LandingModule, { status: "live" }>;

/**
 * Every module the landing names. The strip, the module grid, the footer and
 * the counts in the copy all read from here. They used to be three
 * hand-written lists, and Sports shipped in the portal without reaching any of
 * them. `modules.test.ts` holds this list to the portal nav, so a page added
 * there fails CI until it has copy here.
 */
export const LANDING_MODULES: LandingModule[] = [
  {
    area: "Finance",
    name: "Portfolio",
    title: "Portfolio",
    description:
      "Every position priced from market data — value, cost basis and all-time return in one view. The investment methods you follow sit one tab over, and the full history exports to CSV.",
    highlights: [
      "Total value, profit and what you put in, repriced from daily market data",
      "Where your money sits, method by method",
      "Every transaction with its status, and the whole history as a CSV",
    ],
    icon: Wallet,
    status: "live",
    href: "/portal/finance/portfolio",
  },
  {
    area: "Finance",
    name: "Plans",
    title: "Finance Plans",
    description:
      "Model income, expenses and debts, then confirm each month against what really happened — the chart keeps your real history apart from the forecast. Compare scenarios side by side.",
    highlights: [
      "Income, expenses and debts month by month, up to ten years ahead",
      "Confirm each month against your real balances: history stays apart from the forecast",
      "Scenarios side by side, and a debt payoff by avalanche or snowball",
    ],
    icon: TrendingUp,
    status: "live",
    href: "/portal/finance/plans",
  },
  {
    area: "Finance",
    name: "Trading Journal",
    title: "Trading Journal",
    description:
      "Log every trade and see it on a calendar of green and red days, with the equity curve, win rate and profit factor behind it. Your plans grow the account at its own recent pace.",
    highlights: [
      "A calendar of green and red days, with each week's total",
      "Equity curve, win rate, profit factor, and results by symbol and by setup",
      "Deposits, withdrawals and balance adjustments for swaps and commissions",
    ],
    icon: ChartCandlestick,
    status: "live",
    href: "/portal/finance/trading",
  },
  {
    area: "Productivity",
    name: "Board",
    title: "Productivity Board",
    description:
      "A fresh board every day. Drag tasks across your columns, and whatever you didn't finish is offered to the next day.",
    highlights: [
      "A fresh board each day, with the columns you choose",
      "What you did not finish is offered to the next day",
      "A priority and a due date on every card",
    ],
    icon: Kanban,
    status: "live",
    href: "/portal/productivity/board",
  },
  {
    area: "Productivity",
    name: "Road Paths",
    title: "Road Paths",
    description:
      "Habits on the days you choose: each one lands on your board by itself, with a streak and a calendar of the days you kept it.",
    highlights: [
      "Habits on the weekdays you pick",
      "Each one is on that day's board without being added",
      "A streak, and a calendar of the days you kept it",
    ],
    icon: Target,
    status: "live",
    href: "/portal/productivity/road-paths",
  },
  {
    area: "Entertainment",
    name: "Travel Planner",
    title: "Travel Planner",
    description:
      "Flights, cruises, stays and activities on one calendar you can drag to re-plan. Track who is going and who pays for what, then share a private link per traveller — QR code included.",
    highlights: [
      "Flights, stays, cruises and activities on a calendar you can drag",
      "Who is going, and who pays for what",
      "A private link per traveller, QR code included",
    ],
    icon: Plane,
    status: "live",
    href: "/portal/entertainment/travel-planner",
  },
  {
    area: "Entertainment",
    name: "Sports",
    title: "Sports",
    description:
      "Live scores, standings and brackets for F1, football and the World Cup, tennis, padel, LoL, the NBA and the NFL. Pick the sports you follow and their highlights land on your dashboard.",
    highlights: [
      "F1, football, tennis, padel, LoL, the NBA, NFL, MLB, NHL and surf",
      "Scores, standings, brackets and news for each",
      "Your favourites as cards on your dashboard",
    ],
    icon: Trophy,
    status: "live",
    href: "/portal/entertainment/sports",
  },
  {
    area: "Wellness",
    name: "Calories",
    title: "Calories",
    description:
      "Your daily calories for a goal — lose, keep or gain weight — from your age, height, weight and how active you are, with the protein, fat and carbs to match.",
    highlights: [
      "Daily calories to lose, keep or gain weight",
      "The protein, fat and carbs to match",
      "Shows how the number was worked out",
    ],
    icon: HeartPulse,
    status: "live",
    href: "/portal/wellness/calories",
  },
  {
    area: "Automation",
    name: "Integrations",
    title: "Integrations",
    description:
      "Connect the places you book with and do the routine from the portal. First up: a haircut at Men's Barber Shop — pick the day, see the open times, confirm.",
    highlights: [
      "Search and add integrations to your account",
      "Your sign-in is stored encrypted, never shown again",
      "Book a barbershop appointment in a few taps",
    ],
    icon: Plug,
    status: "live",
    href: "/portal/integrations",
  },
  {
    area: "Entertainment",
    name: "Videos",
    title: "Videos",
    description:
      "The YouTube channels you follow, grouped into packs by subject. Their new videos land on one page each day, and a pack you share is one tap for someone else to follow.",
    highlights: [
      "Packs of channels: finance, growth, whatever you watch",
      "Each day's new videos in one place, played right there",
      "Share a pack and other members can subscribe to it",
    ],
    icon: MonitorPlay,
    status: "live",
    href: "/portal/entertainment/videos",
  },
];

export const LIVE_MODULES: LiveLandingModule[] = LANDING_MODULES.filter(
  (module): module is LiveLandingModule => module.status === "live"
);

export const SOON_MODULES: LandingModule[] = LANDING_MODULES.filter(
  (module) => module.status === "soon"
);

const COUNT_WORDS = ["no", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten"];

/** The counts sit inside prose, so they read as words ("six", not "6"). */
export function countWord(n: number): string {
  return COUNT_WORDS[n] ?? String(n);
}
