"use client";

import type { ReactNode } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";

import { Button } from "@/components/ui/button";
import { useIsMobile } from "@/hooks/use-mobile";
import { Heading } from "@/components/ui/typography";

/** Where `AppHeader` leaves room for the page that is open. */
export const PHONE_HEADER_SLOT = "phone-header-slot";

/**
 * On a phone, a page inside something (one plan, one trip) puts its way back,
 * its name and its actions in the app's top bar, which otherwise holds a logo
 * while the page spends two more rows on the same three things. The bar pins
 * itself while it carries a page (see `AppHeader`).
 *
 * A page at the top of its area has no way back, and puts only its name here:
 * the bar then names the page instead of holding a logo over a title, and
 * scrolls away with it.
 *
 * One copy, a phone's only: the page keeps its own header from `md` up and
 * hides it below (`max-md:hidden`).
 */
export function PhoneHeader({
  back,
  title,
  heading = false,
  decorative = false,
  children,
}: {
  back?: { href: string; label: string };
  title: ReactNode;
  /** The page's own title is hidden on a phone, so this one is its `h1`. */
  heading?: boolean;
  /** The page keeps its own `h1` for a screen reader; this copy is for the eye. */
  decorative?: boolean;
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
      {back && (
        <Button variant="ghost" size="icon" className="-ml-1 shrink-0" asChild data-phone-back>
          <Link href={back.href} aria-label={`Back to ${back.label}`}>
            <ArrowLeft aria-hidden />
          </Link>
        </Button>
      )}
      {back ? (
        <Title aria-hidden={decorative || undefined} className="min-w-0 flex-1 truncate text-lg font-normal">
          {title}
        </Title>
      ) : (
        <Heading level="title" asChild>
          <Title aria-hidden={decorative || undefined} className="min-w-0 flex-1 truncate pl-1 sm:pl-2">
            {title}
          </Title>
        </Heading>
      )}
      {children && <div className="flex shrink-0 items-center gap-0.5">{children}</div>}
    </>,
    slot
  );
}
