"use client";

import { useMemo } from "react";

import { Card, CardContent } from "@/components/ui/card";
import type { BracketRound, Team } from "@/types/sports";

import { KnockoutBracket } from "../shared/knockout-bracket";

export function ArenaBracket({ rounds, teams }: { rounds: BracketRound[]; teams: Team[] }): React.ReactElement {
  const byId = useMemo(() => new Map(teams.map((t) => [t.id, t])), [teams]);
  return (
    <Card size="sm">
      <CardContent>
        <KnockoutBracket rounds={rounds} teams={byId} />
      </CardContent>
    </Card>
  );
}
