"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Clock, Sparkles } from "lucide-react";

import { useDevToolsCommands, useRegisterDevTool } from "@/components/dev-tools/dev-tools-context";
import { useReaderTimeZone } from "@/components/reader-time-zone";
import { cn } from "@/lib/utils";
import { DAY_PARTS, greeting, greetingFor, msToNextHour } from "@/lib/utils/greeting";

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
  const [checkTool] = useState(() => ({
    id: "dashboard:check-greeting",
    kind: "action" as const,
    label: "Check the greeting now",
    description: "Run the hourly check: the greeting goes to the one for this hour, if it is another.",
    section: "Dashboard",
    icon: Clock,
    onRun: () => {
      window.setTimeout(() => devTools?.setOpen(false), 0);
      show(greeting(current.current.timeZone, current.current.name));
    },
  }));
  const [playTool] = useState(() => ({
    id: "dashboard:play-greeting",
    kind: "action" as const,
    label: "Play the greeting change",
    description: "Move the greeting to the next part of the day, to watch it change. The next check puts it back.",
    section: "Dashboard",
    icon: Sparkles,
    onRun: () => {
      window.setTimeout(() => devTools?.setOpen(false), 0);
      setShown((now) => {
        const at = DAY_PARTS.findIndex((part) => now.text.startsWith(part));
        const text = greetingFor(DAY_PARTS[(at + 1) % DAY_PARTS.length], current.current.name);
        return { text, previous: now.text, moved: true };
      });
    },
  }));
  useRegisterDevTool(checkTool);
  useRegisterDevTool(playTool);

  return (
    <p className="relative min-w-0 truncate text-lg font-semibold tracking-tight sm:text-xl">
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
