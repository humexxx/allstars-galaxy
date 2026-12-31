import type { ReactNode } from "react";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";

import { PhoneHeader } from "@/components/portal/phone-header";
import { Button } from "@/components/ui/button";
import { Eyebrow, Heading, Text } from "@/components/ui/typography";
import { cn } from "@/lib/utils";

type PageHeaderBack =
  | { href: string; label: string }
  | { onClick: () => void; label: string };

type PageHeaderProps = {
  title: ReactNode;
  description?: ReactNode;
  /** Small caps line above the title ("Formula 1"). */
  eyebrow?: ReactNode;
  /** Inline after the title: a status badge, a "Syncing" indicator. */
  badge?: ReactNode;
  /** A muted line under the description: a period, a date. */
  meta?: ReactNode;
  /** The one "back" pattern: a ghost link above the title (an arrow before it when compact). */
  back?: PageHeaderBack;
  actions?: ReactNode;
  /**
   * Secondary actions for a phone's top bar, beside the badge: icon buttons of
   * 40px with a name, or a "..." menu. The copies in `actions` are then
   * `hidden md:inline-flex`. A page with `back` fills the bar itself, through
   * its own `PhoneHeader`, and this draws nothing there.
   */
  phoneActions?: ReactNode;
  /**
   * `compact` is for dense data surfaces (plan editor, portfolio), where the
   * page title is one step down the scale so the data starts higher.
   */
  size?: "default" | "compact";
  className?: string;
};

export function PageHeader({
  title,
  description,
  eyebrow,
  badge,
  meta,
  back,
  actions,
  phoneActions,
  size = "default",
  className,
}: PageHeaderProps) {
  // A phone's top bar names a page that has no way back (`PhoneHeader`), so
  // the page does not spend a row of its own on the same words.
  const inBar = !back;
  const onlyTitle = inBar && !eyebrow && !description && !meta;
  return (
    // Sized by its own width, not the screen's: from `lg` the sidebar takes
    // 192px, and a screen-width `sm:flex-row` squeezed the title into a
    // one-word column beside three actions.
    <header
      className={cn(
        "@container/page-header flex flex-col gap-2",
        // Nothing left to show on a phone once the title, its badge and the
        // secondary actions are in the bar and the main action in the thumb
        // bar: an empty row still cost its gap.
        // `sr-only`, not hidden: the page's `h1` lives in here.
        onlyTitle &&
          "max-md:[&:not(:has(:is(a,button,input,[role=tablist]):not(.hidden,.hidden_*,[data-bar-copy]_*,[data-thumb-place]_*)))]:sr-only",
        className
      )}
    >
      {inBar && (
        <PhoneHeader title={title} decorative>
          {badge}
          {phoneActions}
        </PhoneHeader>
      )}
      {back && size === "default" && <PageHeaderBackButton back={back} />}
      {/* Compact centres the title row on the actions: the h3 is shorter than
          the tab list, and top-aligned it sat visibly high. */}
      <div
        className={cn(
          "flex flex-wrap justify-between gap-x-4 gap-y-3 @2xl/page-header:flex-nowrap",
          size === "compact" ? "@2xl/page-header:items-center" : "@2xl/page-header:items-start"
        )}
      >
        <div className={cn("flex min-w-0 flex-col gap-1", onlyTitle && "max-md:sr-only")}>
          {eyebrow && <Eyebrow as="div">{eyebrow}</Eyebrow>}
          <div className={cn("flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1", inBar && "max-md:sr-only")}>
            {back && size === "compact" && <PageHeaderBackButton back={back} iconOnly />}
            <Heading level="title" as="h1">
              {title}
            </Heading>
            {badge && inBar ? (
              // The bar has its own copy on a phone: `sr-only` alone left this
              // one in the tab order, unseen.
              <span data-bar-copy className="contents max-md:hidden">
                {badge}
              </span>
            ) : (
              badge
            )}
          </div>
          {description && (
            <Text variant="muted" as="div">
              {description}
            </Text>
          )}
          {meta && (
            <Text variant="small" as="div" className="tabular-nums">
              {meta}
            </Text>
          )}
        </div>
        {actions && (
          <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div>
        )}
      </div>
    </header>
  );
}

function PageHeaderBackButton({
  back,
  iconOnly = false,
}: {
  back: PageHeaderBack;
  iconOnly?: boolean;
}) {
  const content = (
    <>
      <ArrowLeft aria-hidden />
      {!iconOnly && back.label}
    </>
  );
  const props = iconOnly
    ? ({ size: "icon-sm", className: "-ml-2", "aria-label": `Back to ${back.label}` } as const)
    : ({ size: "sm", className: "-ml-2 self-start" } as const);
  if ("href" in back) {
    return (
      <Button variant="ghost" {...props} asChild>
        <Link href={back.href}>{content}</Link>
      </Button>
    );
  }
  return (
    <Button variant="ghost" {...props} onClick={back.onClick}>
      {content}
    </Button>
  );
}
