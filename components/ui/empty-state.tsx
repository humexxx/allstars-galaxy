import type { ComponentType, ReactNode } from "react";

import { Card } from "@/components/ui/card";
import { Heading, Text } from "@/components/ui/typography";
import { cn } from "@/lib/utils";

type EmptyStateProps = {
  title: string;
  description?: ReactNode;
  icon?: ComponentType<{ className?: string }>;
  action?: ReactNode;
  className?: string;
  /**
   * `inline` — a quiet placeholder inside a card or list: "nothing here yet".
   * `card` — a whole-page empty state (first run, not found), centred in the
   * content area on its own card.
   */
  variant?: "card" | "inline";
  /** Heading tag for the card variant. A not-found or first-run page has no
   *  other heading, so it passes `"h1"`. */
  titleAs?: "h1" | "h2" | "h3";
};

export function EmptyState({
  title,
  description,
  icon: Icon,
  action,
  className,
  variant = "inline",
  titleAs = "h2",
}: EmptyStateProps) {
  if (variant === "card") {
    return (
      <div
        data-slot="empty-state"
        className={cn(
          // No side padding: the page already has its gutter, and a second
          // one set the card 16px in from every other card's edge on a phone.
          // Centred on a phone, where the middle is the thumb's. On a wide
          // screen it hangs from the top instead: centred in a tall window on
          // top of its padding, it sat below the middle with a void above.
          "flex flex-1 items-center justify-center py-4 pt-8 md:items-start md:pt-12 lg:pt-16",
          className
        )}
      >
        <Card className="w-full max-w-md items-center gap-6 px-6 py-8 text-center">
          {Icon && (
            <div className="rounded-full bg-primary-container p-5 text-primary-container-foreground">
              <Icon aria-hidden className="size-10" />
            </div>
          )}
          <div className="flex flex-col gap-2">
            <Heading level="h5" as={titleAs}>
              {title}
            </Heading>
            {description && (
              <Text variant="muted" as="div">
                {description}
              </Text>
            )}
          </div>
          {action && <div className="flex w-full flex-col gap-2">{action}</div>}
        </Card>
      </div>
    );
  }

  return (
    <div
      data-slot="empty-state"
      className={cn(
        "flex flex-col items-center justify-center gap-3 rounded-xl bg-muted/50 p-8 text-center",
        className
      )}
    >
      {Icon && (
        <span className="grid size-14 place-items-center rounded-full bg-primary-container text-primary-container-foreground">
          <Icon aria-hidden className="size-6" />
        </span>
      )}
      <div className="flex flex-col gap-1">
        <Text weight="medium">{title}</Text>
        {description && (
          <Text variant="muted" as="div">
            {description}
          </Text>
        )}
      </div>
      {action}
    </div>
  );
}
