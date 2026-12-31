"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Sparkles } from "lucide-react";

import { useDevToolsCommands, useRegisterDevTool } from "@/components/dev-tools/dev-tools-context";
import { useReaderTimeZone } from "@/components/reader-time-zone";
import { cn } from "@/lib/utils";
import { DAY_PARTS, greeting, greetingFor, msToNextHour } from "@/lib/utils/greeting";

/** How long the played change stays up before the check puts the real greeting back. */
const PLAY_BACK_MS = 2500;

type Shown = { text: string; previous: string | null; moved: boolean };

/**
 * The dashboard's greeting, kept true while the page stays open: it is read
 * again each time the reader's clock turns the hour, and when the tab comes
 * back from the background (a sleeping tab's timers do not run). When the
 * part of the day changed, the old line lifts away and the new one rises in.
 */
export function LiveGreeting({ initial, name }: { initial: string; name: string | null }): React.ReactElement {
  const timeZone = useReaderTimeZone();
  const [shown, setShown] = useState<Shown>({ text: initial, previous: null, moved: false });
  const show = useCallback(
    (text: string): void => setShown((now) => (now.text === text ? now : { text, previous: now.text, moved: true })),
    []
  );

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    const check = (): void => {
      show(greeting(timeZone, name));
      clearTimeout(timer);
      // A second past the hour, so the clock has turned by the time it is read.
      timer = setTimeout(check, msToNextHour(timeZone) + 1000);
    };
    const onVisible = (): void => {
      if (document.visibilityState === "visible") check();
    };
    // Not straight away in the effect: the layout that made `initial` outlives
    // navigations, so coming back to the dashboard hours later starts stale.
    timer = setTimeout(check, 0);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [timeZone, name, show]);

  const devTools = useDevToolsCommands();
  // The tools are made once; the zone arrives a render later on a first visit.
  const current = useRef({ timeZone, name });
  useEffect(() => {
    current.current = { timeZone, name };
  }, [timeZone, name]);
  const [playTool] = useState(() => ({
    id: "dashboard:play-greeting",
    kind: "action" as const,
    label: "Play the greeting change",
    description:
      "Move the greeting to the next part of the day, then run the hourly check, which puts it back.",
    section: "Dashboard",
    icon: Sparkles,
    onRun: () => {
      window.setTimeout(() => devTools?.setOpen(false), 0);
      setShown((now) => {
        const at = DAY_PARTS.findIndex((part) => now.text.startsWith(part));
        const text = greetingFor(DAY_PARTS[(at + 1) % DAY_PARTS.length], current.current.name);
        return { text, previous: now.text, moved: true };
      });
      window.setTimeout(
        () => show(greeting(current.current.timeZone, current.current.name)),
        PLAY_BACK_MS
      );
    },
  }));
  useRegisterDevTool(playTool);

  return (
    // The margins bring it to the page's own gutter (`PortalPageContainer`);
    // from `md` to `lg` it follows the menu button instead.
    <p className="relative min-w-0 truncate max-sm:ml-1 sm:max-md:ml-2 lg:ml-2 text-xl font-normal tracking-tight sm:text-2xl">
      {shown.previous !== null && (
        <span
          key={`was-${shown.previous}`}
          aria-hidden
          className="greeting-out absolute inset-x-0 top-0 truncate motion-reduce:hidden"
          onAnimationEnd={() => setShown((now) => ({ ...now, previous: null }))}
        >
          {shown.previous}
        </span>
      )}
      <span key={shown.text} className={cn("block truncate", shown.moved && "greeting-in")}>
        {shown.text}
      </span>
    </p>
  );
}
