import { Eyebrow, Mono, Text } from "@/components/ui/typography";
import { cn } from "@/lib/utils";

const VALUE_SIZE = {
  sm: "text-base sm:text-lg",
  md: "text-lg",
  lg: "text-lg sm:text-xl lg:text-2xl",
} as const;

export type StatTileSize = keyof typeof VALUE_SIZE;

type StatTileProps = {
  label: React.ReactNode;
  value: React.ReactNode;
  hint?: React.ReactNode;
  /** A background class for a dot before the label, tying the figure to a series colour. */
  swatch?: string;
  /** On a muted rounded box of its own, for a row of tiles; bare inside a card's list. */
  boxed?: boolean;
  /** A name or a phrase rather than a figure: set in the body face, not the numeric one. */
  words?: boolean;
  size?: StatTileSize;
  className?: string;
};

/**
 * A small labelled figure: a `dt` and a `dd`, so it sits inside a `<dl>`.
 * StatCard is the whole-card version.
 */
export function StatTile({
  label,
  value,
  hint,
  swatch,
  boxed = false,
  words = false,
  size = "md",
  className,
}: StatTileProps): React.ReactElement {
  return (
    <div className={cn("flex min-w-0 flex-col", boxed ? "gap-1 rounded-lg bg-muted/50 p-3" : "gap-0.5", className)}>
      <dt className="flex items-center gap-1.5">
        {swatch && <span className={cn("size-2 shrink-0 rounded-full", swatch)} aria-hidden="true" />}
        <Eyebrow>{label}</Eyebrow>
      </dt>
      <dd className="flex flex-col">
        {words ? (
          <Text as="span" weight="medium" className="wrap-anywhere">
            {value}
          </Text>
        ) : (
          <Mono className={cn("font-medium tabular-nums", VALUE_SIZE[size])}>{value}</Mono>
        )}
        {hint && <Text variant="small">{hint}</Text>}
      </dd>
    </div>
  );
}
