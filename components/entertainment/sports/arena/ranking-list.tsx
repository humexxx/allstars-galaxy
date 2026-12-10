import { Mono, Text } from "@/components/ui/typography";
import type { SoloRanking } from "@/lib/sports/arena-solo";

/** A ranking as rows a phone can read: place, face, name, and the one figure it is sorted by. */
export function RankingList({ ranking }: { ranking: SoloRanking }): React.ReactElement {
  return (
    <ol className="grid gap-2 lg:grid-cols-2" aria-label={ranking.label}>
      {ranking.rows.map((row) => (
        <li key={row.key} className="flex items-center gap-3 rounded-xl border bg-card p-3">
          <Mono className="w-6 shrink-0 text-right text-xs text-muted-foreground tabular-nums">{row.position}</Mono>
          <span className="relative grid size-10 shrink-0 place-items-center overflow-hidden rounded-full bg-muted text-base">
            <span aria-hidden>{row.lead}</span>
            {row.imageUrl && (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={row.imageUrl}
                alt=""
                loading="lazy"
                decoding="async"
                className="absolute inset-0 size-full bg-muted object-cover"
              />
            )}
          </span>
          <div className="flex min-w-0 flex-1 flex-col">
            <span className="truncate text-sm">{row.name}</span>
            {row.detail && <Text className="truncate text-xs text-muted-foreground">{row.detail}</Text>}
          </div>
          <div className="flex shrink-0 flex-col items-end">
            <Mono className="text-sm font-semibold tabular-nums">{row.value}</Mono>
            <Text className="text-2xs text-muted-foreground">{ranking.valueLabel}</Text>
          </div>
        </li>
      ))}
    </ol>
  );
}
