import { EmptyState } from "@/components/ui/empty-state";
import { Heading, Mono, Text } from "@/components/ui/typography";
import type { TeamRoster } from "@/types/sports";

function initials(name: string): string {
  return name
    .split(/\s+/)
    .map((part) => part.charAt(0))
    .slice(0, 2)
    .join("")
    .toUpperCase();
}

/** A team's players, in the groups its sport lines them up in. */
export function Squad({ roster }: { roster: TeamRoster | null }): React.ReactElement {
  if (!roster) {
    return <EmptyState title="No squad to show" description="This team's players are not published where we read them." />;
  }
  return (
    <div className="flex flex-col gap-6">
      {roster.coach && (
        <Text className="text-sm text-muted-foreground">
          Head coach <span className="text-foreground">{roster.coach}</span>
        </Text>
      )}
      {roster.groups.map((group) => (
        <section key={group.label} className="flex flex-col gap-3">
          <Heading level="h6" as="h2">
            {group.label}
          </Heading>
          <ul className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {group.players.map((player) => (
              <li key={player.id} className="flex items-center gap-3 rounded-xl border bg-card p-3">
                <span className="relative grid size-12 shrink-0 place-items-center overflow-hidden rounded-full bg-muted text-xs text-muted-foreground">
                  {initials(player.name)}
                  {player.headshotUrl && (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={player.headshotUrl}
                      alt=""
                      loading="lazy"
                      decoding="async"
                      className="absolute inset-0 size-full object-cover"
                    />
                  )}
                </span>
                <div className="flex min-w-0 flex-1 flex-col">
                  <span className="truncate text-sm">{player.name}</span>
                  <Text className="truncate text-xs text-muted-foreground">
                    {[player.position, player.age ? `${player.age} yrs` : null, player.nationality]
                      .filter(Boolean)
                      .join(" · ")}
                  </Text>
                </div>
                {player.jersey && <Mono className="text-sm text-muted-foreground tabular-nums">{player.jersey}</Mono>}
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
