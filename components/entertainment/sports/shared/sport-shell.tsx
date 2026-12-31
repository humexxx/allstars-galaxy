"use client";

import { PhoneHeader } from "@/components/portal/phone-header";
import { useIsMobile } from "@/hooks/use-mobile";
import {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
} from "react";
import Link from "next/link";
import { ArrowLeft, ChevronDown, ChevronLeft, ChevronRight } from "lucide-react";

import { Button } from "@/components/ui/button";

import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Heading, Text } from "@/components/ui/typography";
import { SPORTS_BY_ID } from "@/lib/data/sports/registry";
import { cn } from "@/lib/utils";
import type { SportId } from "@/types/sports";

import { revealInRow, scrollByFrom } from "./scroll";

/**
 * What the hub sets at the end of every sport's name row: the favourites
 * button and the sport picker. A context, so each view's shell carries them
 * without every view passing them on.
 */
export const SportHubControls = createContext<ReactNode>(null);

/**
 * Told which tab the reader opened, by its value. The hub writes it into the
 * address, so a refresh, Back and a copied link keep the tab; a page outside
 * the hub (a race, a tournament) gives none, and its tabs stay its own.
 */
export const SportTabShown = createContext<((tab: string) => void) | null>(null);

/** A Radix tab's value, from the id it gives its trigger (`…-trigger-<value>`). */
function tabValue(trigger: Element | null): string | null {
  const at = trigger?.id.lastIndexOf("-trigger-") ?? -1;
  return trigger && at >= 0 ? trigger.id.slice(at + "-trigger-".length) : null;
}

type SportShellProps = {
  /** The sport, whose emoji (the sport picker's) leads the title. */
  sportId?: SportId;
  /** An emoji of the view's own instead of the sport's (the World Cup's trophy). */
  emoji?: string;
  title: string;
  subtitle?: string;
  /**
   * The competitions the title can switch to (football's leagues, LoL's
   * leagues and events), as a dropdown menu's items: the title becomes the
   * menu's button, in the same type.
   */
  titleMenu?: ReactNode;
  /**
   * The page this one sits under (a tournament's sport): the title becomes a
   * breadcrumb in the heading's type, "Padel › Kuwait Major 2026", its first
   * step the way back.
   */
  parent?: { label: string; href: string };
  /**
   * The pages either side of this one in its series (the race before, the
   * race after): two arrows beside the name, so a season is read through
   * without going back to its list between each.
   */
  siblings?: { previous?: SiblingPage; next?: SiblingPage };
  /**
   * The same competitions in sight, as a row of chips between the name and the
   * tabs (`CompetitionRail`).
   */
  rail?: ReactNode;
  /** Tab strip: the sticky row under the name. */
  tabs?: ReactNode;
  children: ReactNode;
  className?: string;
};

type SiblingPage = { label: string; href: string };

const SELECTED_TAB = '[role="tab"][aria-selected="true"]';

/**
 * Generic header + body wrapper used by every sport view, and the page's
 * heading: the sports hub has no `PageHeader`, so the sport or competition is
 * the `<h1>`.
 *
 * Two rows, at every width, the way a repository or a league page reads: the
 * name (with the hub's favourites and sport picker on its right, and the
 * competitions to switch to under the title itself) scrolls away, and the
 * tabs under it stick below the app header. Once the name has gone, a compact copy of it
 * slides into the tabs row so a stuck bar still says what it is about. The
 * name and the tabs used to share one row from `@4xl`, where a two-line title
 * centred on the row and tabs sitting on its border never lined up.
 */
export function SportShell({
  sportId,
  emoji: ownEmoji,
  title,
  subtitle,
  titleMenu,
  parent,
  siblings,
  rail,
  tabs,
  children,
  className,
}: SportShellProps): React.ReactElement {
  const hubControls = useContext(SportHubControls);
  const tabShown = useContext(SportTabShown);
  const emoji = ownEmoji ?? (sportId && SPORTS_BY_ID.get(sportId)?.emoji);
  const titleRef = useRef<HTMLDivElement>(null);
  const tabsRef = useRef<HTMLDivElement>(null);
  const scrollerRef = useRef<HTMLDivElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const hasTabs = Boolean(tabs);
  const titleGone = useScrolledAway(titleRef, hasTabs);

  // A new tab picked while the bar is stuck opened part-way down its panel,
  // as far down as the old one had been read. Put its top back under the bar.
  // The views own their Tabs, so the shell watches the triggers rather than
  // a value it is never given.
  useEffect(() => {
    const tabsRow = tabsRef.current;
    const scroller = scrollerRef.current;
    const content = contentRef.current;
    if (!tabsRow || !scroller || !content) return;
    // A view can open on its last tab (LoL's playoffs), past a phone's edge.
    const revealSelectedTab = (): void =>
      revealInRow(scroller, scroller.querySelector(SELECTED_TAB));
    revealSelectedTab();
    // A switch of league can bring its opening tab in already selected.
    const isPicked = (node: Node): boolean =>
      node instanceof Element && node.matches(SELECTED_TAB);
    const observer = new MutationObserver((records) => {
      const picked = records.some((record) =>
        record.type === "childList" ? Array.from(record.addedNodes).some(isPicked) : isPicked(record.target)
      );
      if (!picked) return;
      revealSelectedTab();
      const value = tabValue(scroller.querySelector(SELECTED_TAB));
      if (value) tabShown?.(value);
      const hidden = tabsRow.getBoundingClientRect().bottom - content.getBoundingClientRect().top;
      if (hidden > 0) scrollByFrom(content, -hidden);
    });
    observer.observe(tabsRow, { subtree: true, childList: true, attributes: true, attributeFilter: ["aria-selected"] });
    return () => observer.disconnect();
  }, [hasTabs, tabShown]);

  // The compact name takes its width out of the tabs' scroller, which can
  // leave the selected tab past the edge (LoL's fourth).
  useEffect(() => {
    const scroller = scrollerRef.current;
    if (titleGone && scroller) revealInRow(scroller, scroller.querySelector(SELECTED_TAB));
  }, [titleGone]);

  // With a menu, the heading is pulled out by the button's padding, so the
  // name still lines up with the subtitle. Pulling the button out instead
  // capped it at the heading's width, 16px short of the name.
  const heading = (
    <Heading level="title" as="h1" className={cn("min-w-0", titleMenu && "-mx-2", parent && !titleMenu && "max-md:sr-only")}>
      {titleMenu ? (
        <DropdownMenu>
          <DropdownMenuTrigger className="group/title -my-0.5 flex max-w-full cursor-pointer items-center gap-1.5 rounded-md px-2 py-0.5 text-left transition-colors state-layer focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring data-[state=open]:bg-foreground/8">
            <span className="truncate">{title}</span>
            <ChevronDown
              aria-hidden
              className="size-4 shrink-0 text-muted-foreground transition-transform group-hover/title:text-foreground group-data-[state=open]/title:rotate-180"
            />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start" className="min-w-56">
            {titleMenu}
          </DropdownMenuContent>
        </DropdownMenu>
      ) : (
        <span className="line-clamp-2 sm:line-clamp-1">{title}</span>
      )}
    </Heading>
  );

  const onPhone = useIsMobile();
  return (
    <div className={cn("@container flex flex-col", className)}>
      {/* Under a sport, a phone's top bar is the way back and the name. */}
      {parent ? (
        <PhoneHeader back={parent} title={title} />
      ) : (
        // The hub names itself in the bar too, where a logo stood over the name.
        <PhoneHeader
          title={
            <>
              {emoji && <span aria-hidden>{emoji} </span>}
              {title}
            </>
          }
        />
      )}
      {!parent && onPhone && (
        <div className="flex flex-col pb-3 md:hidden">
          <h1 className="sr-only">{title}</h1>
          {subtitle && (
            <Text variant="muted" className="truncate">
              {subtitle}
            </Text>
          )}
        </div>
      )}
      <div
        ref={titleRef}
        // From `@5xl` the sports stay on the name's line and slide sideways
        // rather than wrap under it into a row of their own.
        className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 pb-4 @5xl:flex-nowrap"
      >
        {/* From `@5xl`, where the sports share this line, the name keeps its
            width and the strip of sports is what gives way: it scrolls. */}
        <div
          className={cn(
            "flex min-w-0 items-center gap-3 @5xl:max-w-3/5 @5xl:shrink-0",
            // The bar names the hub on a phone; its menu repeats the rail below.
            !parent && "max-md:hidden"
          )}
        >
          {parent ? (
            // The way back, where the sport's emoji stands on its own page: the
            // breadcrumb's first step alone did not read as something to press.
            <Button variant="outline" size="icon" asChild className="shrink-0 max-md:hidden">
              <Link href={parent.href} aria-label={`Back to ${parent.label}`} title={`Back to ${parent.label}`}>
                <ArrowLeft />
              </Link>
            </Button>
          ) : (
            emoji && (
              <span
                aria-hidden
                className="grid size-10 shrink-0 place-items-center rounded-lg bg-card text-xl ring-1 ring-foreground/10"
              >
                {emoji}
              </span>
            )
          )}
          <div className="flex min-w-0 flex-col">
            {parent ? (
              <div className="flex min-w-0 items-center gap-1.5">
                {/* On a phone the button before it is the way back, and the name gets the line. */}
                <nav aria-label="Breadcrumb" className="hidden shrink-0 @xl:block">
                  <Heading level="title" asChild>
                    <Link
                      href={parent.href}
                      className="rounded-sm text-muted-foreground transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-hidden"
                    >
                      {parent.label}
                    </Link>
                  </Heading>
                </nav>
                <ChevronRight aria-hidden className="hidden size-4 shrink-0 text-muted-foreground @xl:block" />
                {heading}
              </div>
            ) : (
              heading
            )}
            {subtitle && (
              <Text variant="muted" className="truncate">
                {subtitle}
              </Text>
            )}
          </div>
          {siblings && (siblings.previous || siblings.next) && (
            <nav aria-label="Previous and next" className="flex shrink-0 items-center gap-1">
              <SiblingLink page={siblings.previous} direction="previous" />
              <SiblingLink page={siblings.next} direction="next" />
            </nav>
          )}
        </div>
        {hubControls && (
          // Under a sport (a race, a tournament) the breadcrumb is the way
          // back: the sports only show where they fit on the name's line,
          // not as a row of their own between the name and the tabs.
          <div className={cn("max-w-full min-w-0 items-center gap-2", parent ? "hidden @5xl:flex" : "flex")}>
            {hubControls}
          </div>
        )}
      </div>
      {rail}
      {tabs && (
        // globals.css gives what follows `data-sport-tabs` a scroll margin, so
        // a control that takes focus is scrolled clear of the bar.
        <div
          ref={tabsRef}
          data-sport-tabs
          data-under-phone-header={parent ? "" : undefined}
          className={cn(
            "sticky top-0 z-20 flex h-12 min-w-0 items-end gap-4 border-b bg-background md:bg-background/75 md:backdrop-blur",
            // The pinned top bar holds the first 56px on a phone.
            parent && "max-md:top-14"
          )}
        >
          {/* The name again, small, only while the row above is out of
              sight; the h1 is still there for a screen reader. On a phone the
              emoji stands for it, or the name pushes the tabs off the edge. */}
          {titleGone && (
            <span
              aria-hidden
              className={cn(
                "flex max-w-40 min-w-0 shrink-0 items-center gap-2 self-center text-sm font-medium @xl:max-w-64",
                parent && "max-md:hidden"
              )}
            >
              {emoji && <span className="text-base leading-none">{emoji}</span>}
              <span className={cn("truncate", emoji && "hidden @xl:block")}>{title}</span>
            </span>
          )}
          {/* Scrolls sideways when the tabs outrun a phone (LoL's four
              during Worlds). Bottom-aligned, and let down over the border
              with room under the list, so a line tab's underline still lands
              on the border instead of being clipped by the scroller. */}
          <div
            ref={scrollerRef}
            className={cn(
              "relative -mb-0.5 flex min-w-0 flex-1 overflow-x-auto overflow-y-hidden pb-0.5",
              // The first tab's own 16px of padding hangs in the page's gutter, so
              // its word starts on the page's edge — unless the small name is there.
              titleGone ? parent && "max-md:-ml-4" : "-ml-4"
            )}
          >
            {tabs}
          </div>
        </div>
      )}
      <div ref={contentRef} className="min-w-0 pt-6">
        {children}
      </div>
    </div>
  );
}

/** One arrow of the pair; the end of the series keeps its place, switched off. */
function SiblingLink({
  page,
  direction,
}: {
  page: SiblingPage | undefined;
  direction: "previous" | "next";
}): React.ReactElement {
  const Icon = direction === "previous" ? ChevronLeft : ChevronRight;
  if (!page) {
    return (
      <Button variant="ghost" size="icon-sm" disabled aria-label={`No ${direction} one`}>
        <Icon />
      </Button>
    );
  }
  const label = `${direction === "previous" ? "Previous" : "Next"}: ${page.label}`;
  return (
    <Button variant="ghost" size="icon-sm" asChild>
      <Link href={page.href} aria-label={label} title={label}>
        <Icon />
      </Link>
    </Button>
  );
}

/**
 * Whether `ref` has scrolled up out of sight: under the app header from `md`
 * (56px), past the top of the screen on a phone. Starts false, so the
 * server's render and the first client render agree.
 */
function useScrolledAway(ref: RefObject<HTMLElement | null>, active: boolean): boolean {
  const [gone, setGone] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el || !active) return;
    // From `md` the header is pinned over the top 56px; on a phone it scrolls
    // away with the page and the top of the screen is the edge.
    const bar = window.matchMedia("(min-width: 48rem)").matches ? 56 : 0;
    const observer = new IntersectionObserver(
      ([entry]) => setGone(!entry.isIntersecting && entry.boundingClientRect.top < Math.max(bar, 1)),
      { rootMargin: `-${bar}px 0px 0px 0px` }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [ref, active]);
  return gone;
}
