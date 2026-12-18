"use client";

import type { ReactNode } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";

import { Button } from "@/components/ui/button";
import { useIsMobile } from "@/hooks/use-mobile";

/** Where `AppHeader` leaves room for the page that is open. */
export const PHONE_HEADER_SLOT = "phone-header-slot";

/**
 * On a phone, a page inside something (one plan, one trip) puts its way back,
 * its name and its actions in the app's top bar, which otherwise holds a logo
 * while the page spends two more rows on the same three things. The bar pins
 * itself while it carries a page (see `AppHeader`).
 *
 * One copy, a phone's only: the page keeps its own header from `md` up and
 * hides it below (`max-md:hidden`).
 */
export function PhoneHeader({
  back,
  title,
  heading = false,
  children,
}: {
  back: { href: string; label: string };
  title: ReactNode;
  /** The page's own title is hidden on a phone, so this one is its `h1`. */
  heading?: boolean;
  /** The page's actions: icon buttons, a menu. */
  children?: ReactNode;
}): React.ReactElement | null {
  const onPhone = useIsMobile();
  if (!onPhone) return null;
  const slot = document.getElementById(PHONE_HEADER_SLOT);
  if (!slot) return null;
  const Title = heading ? "h1" : "p";
  return createPortal(
    <>
      <Button variant="ghost" size="icon" className="-ml-1 shrink-0" asChild>
        <Link href={back.href} aria-label={`Back to ${back.label}`}>
          <ArrowLeft aria-hidden />
        </Link>
      </Button>
      <Title className="min-w-0 flex-1 truncate text-base font-semibold">{title}</Title>
      {children && <div className="flex shrink-0 items-center gap-0.5">{children}</div>}
    </>,
    slot
  );
}
