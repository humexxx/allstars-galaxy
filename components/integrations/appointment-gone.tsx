"use client";

import { createContext, useContext, useState } from "react";

const Gone = createContext<(() => void) | null>(null);

/**
 * Wraps what shows one appointment (the dashboard's card, a row of the list)
 * and stops drawing it once a cancel inside it succeeds. The server's redraw
 * takes the appointment away too, but on the dashboard that waits on its
 * slowest card, and until then the cancelled haircut still read as booked.
 * Key it by the appointment, or the next one drawn in its place stays hidden.
 */
export function AppointmentGone({ children }: { children: React.ReactNode }): React.ReactNode {
  const [gone, setGone] = useState(false);
  if (gone) {
    // Focus was on the cancel button, which is gone: keep the reader's place here.
    return (
      <span ref={(node) => node?.focus()} tabIndex={-1} className="sr-only">
        Appointment cancelled
      </span>
    );
  }
  return <Gone.Provider value={() => setGone(true)}>{children}</Gone.Provider>;
}

/** Hides the enclosing `AppointmentGone`; does nothing outside one. */
export function useAppointmentGone(): () => void {
  return useContext(Gone) ?? noop;
}

function noop(): void {}
