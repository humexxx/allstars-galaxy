"use client";

import { createContext, useContext, type ReactNode } from "react";

import type { UserRole } from "@/types/user";

/**
 * The signed-in account's own role, from the portal layout: for a loading
 * screen, drawn before its page knows who reads. It decides what is drawn,
 * never what is allowed.
 */
const ReaderRoleContext = createContext<UserRole>("user");

export function ReaderRoleProvider({ role, children }: { role: UserRole; children: ReactNode }): React.ReactElement {
  return <ReaderRoleContext.Provider value={role}>{children}</ReaderRoleContext.Provider>;
}

export function useReaderRole(): UserRole {
  return useContext(ReaderRoleContext);
}
