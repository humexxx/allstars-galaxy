"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { ArrowRight, Menu, X } from "lucide-react";

import { Button } from "@/components/ui/button";

import { GalaxyLogo } from "./galaxy-logo";

// Rooted at "/", so they work from the Modules page as well as the landing.
const NAV_LINKS = [
  { href: "/modules", label: "Modules" },
  { href: "/#how", label: "How it works" },
  { href: "/#galaxy", label: "Manifesto" },
];

const MOBILE_MENU_ID = "landing-mobile-menu";

// Sticky translucent nav with backdrop blur — same treatment as trim-success
// so the landing reads as part of the same product family.
export function LandingNav({ signupsOpen }: { signupsOpen: boolean }) {
  const [open, setOpen] = useState(false);
  const menuButtonRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key !== "Escape") return;
      setOpen(false);
      menuButtonRef.current?.focus();
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [open]);
  const primary = signupsOpen
    ? { href: "/signup", label: "Get started" }
    : { href: "/login", label: "Log in" };

  return (
    <header className="sticky top-0 z-50 border-b bg-background/70 backdrop-blur-xl">
      <div className="mx-auto flex h-14 max-w-7xl items-center justify-between px-6">
        <div className="flex items-center gap-8">
          <Link
            href="/"
            className="flex items-center gap-2 text-base font-semibold tracking-tight"
          >
            <GalaxyLogo className="size-6" />
            Allstars Galaxy
          </Link>
          <nav aria-label="Main" className="hidden items-center gap-6 md:flex">
            {NAV_LINKS.map((link) => (
              <Link
                key={link.label}
                href={link.href}
                className="text-sm text-muted-foreground transition-colors hover:text-foreground"
              >
                {link.label}
              </Link>
            ))}
          </nav>
        </div>

        <div className="hidden items-center gap-2 md:flex">
          {signupsOpen && (
            <Link
              href="/login"
              className="rounded-full px-3 py-1.5 text-sm font-medium text-muted-foreground transition-colors hover:text-foreground"
            >
              Log in
            </Link>
          )}
          <Link
            href={primary.href}
            className="inline-flex h-8 items-center justify-center rounded-full bg-foreground px-4 text-sm font-medium text-background transition hover:bg-foreground/90"
          >
            {primary.label}
            <ArrowRight className="ml-1 size-3" />
          </Link>
        </div>

        <Button
          type="button"
          variant="ghost"
          size="icon"
          aria-label={open ? "Close menu" : "Open menu"}
          aria-expanded={open}
          aria-controls={MOBILE_MENU_ID}
          ref={menuButtonRef}
          className="rounded-full md:hidden"
          onClick={() => setOpen((v) => !v)}
        >
          {open ? <X className="size-5" /> : <Menu className="size-5" />}
        </Button>
      </div>

      {open && (
        <nav id={MOBILE_MENU_ID} aria-label="Main" className="border-t bg-background md:hidden">
          <div className="mx-auto flex w-full max-w-7xl flex-col gap-1 px-6 py-3">
            {NAV_LINKS.map((link) => (
              <Link
                key={link.label}
                href={link.href}
                onClick={() => setOpen(false)}
                className="rounded-md px-3 py-2 text-sm font-medium text-foreground hover:bg-muted"
              >
                {link.label}
              </Link>
            ))}
            <div className="mt-2 flex gap-2">
              {signupsOpen && (
                <Link
                  href="/login"
                  className="flex-1 rounded-full border px-4 py-2 text-center text-sm font-medium text-foreground"
                >
                  Log in
                </Link>
              )}
              <Link
                href={primary.href}
                className="flex-1 rounded-full bg-foreground px-4 py-2 text-center text-sm font-medium text-background"
              >
                {primary.label}
              </Link>
            </div>
          </div>
        </nav>
      )}
    </header>
  );
}
