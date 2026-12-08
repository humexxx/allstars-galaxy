"use client";

import { createContext, useContext, useMemo, useState } from "react";

type Ticks = {
  /** Task id → done, for ticks not yet confirmed by the server. */
  tasks: Record<string, boolean>;
  /** Road path id → done today, for the same ticks seen from the habit. */
  habits: Record<string, boolean>;
};

type TicksContext = Ticks & {
  tick: (taskId: string, roadPathId: string | null, done: boolean) => void;
  untick: (taskId: string, roadPathId: string | null) => void;
};

const Context = createContext<TicksContext | null>(null);
const NONE: Ticks = { tasks: {}, habits: {} };

/**
 * The dashboard card's unconfirmed ticks, shared by its two panels: a habit's
 * task ticked in the checklist marks the habit's own row in the same frame,
 * instead of a round trip later. `serverKey` names what the server last sent;
 * when it changes, the server's answer replaces everything guessed here.
 */
export function DashboardTicks({
  serverKey,
  children,
}: {
  serverKey: string;
  children: React.ReactNode;
}): React.ReactElement {
  const [local, setLocal] = useState<{ key: string } & Ticks>({ key: serverKey, ...NONE });
  const current = local.key === serverKey ? local : NONE;

  const value = useMemo<TicksContext>(() => {
    const update = (change: (now: Ticks) => Ticks): void =>
      setLocal((now) => ({ key: serverKey, ...change(now.key === serverKey ? now : NONE) }));
    return {
      tasks: current.tasks,
      habits: current.habits,
      tick: (taskId, roadPathId, done) =>
        update((now) => ({
          tasks: { ...now.tasks, [taskId]: done },
          habits: roadPathId ? { ...now.habits, [roadPathId]: done } : now.habits,
        })),
      untick: (taskId, roadPathId) =>
        update((now) => {
          const tasks = { ...now.tasks };
          const habits = { ...now.habits };
          delete tasks[taskId];
          if (roadPathId) delete habits[roadPathId];
          return { tasks, habits };
        }),
    };
  }, [serverKey, current.tasks, current.habits]);

  return <Context.Provider value={value}>{children}</Context.Provider>;
}

export function useDashboardTicks(): TicksContext {
  const value = useContext(Context);
  if (!value) throw new Error("useDashboardTicks needs a DashboardTicks above it");
  return value;
}
