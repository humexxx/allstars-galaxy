"use client";

import { FieldLegend, FieldSet } from "@/components/ui/field";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { Text } from "@/components/ui/typography";
import type { PayingTraveller } from "@/lib/travel/discount";

/** "Ana and Alejandra", or "Jason, Ana and Alejandra". */
export function names(ids: string[], travellers: PayingTraveller[]): string {
  const picked = ids.map((id) => travellers.find((t) => t.id === id)?.name ?? "?");
  if (picked.length <= 1) return picked.join("");
  return `${picked.slice(0, -1).join(", ")} and ${picked[picked.length - 1]}`;
}

/** The "Everyone" chip's value inside the group; never saved. */
const EVERYONE = "__everyone__";

/**
 * A row of traveller chips where an empty selection means everybody.
 *
 * "Everyone" is the absence of a choice, not a choice of its own — an empty
 * list is already what both of these fields mean by "all of them". It sits in
 * the same multi-select group so the whole row is one control with one name,
 * and every chip announces whether it is pressed.
 */
export function TravellerChips({
  label,
  travellers,
  selected,
  onChange,
  allLabel,
  hint,
}: {
  label: string;
  travellers: PayingTraveller[];
  selected: string[];
  onChange: (ids: string[]) => void;
  allLabel: string;
  hint: string;
}): React.ReactElement {
  return (
    <FieldSet className="gap-1">
      <FieldLegend variant="label" className="mb-1 text-xs">
        {label}
      </FieldLegend>
      <ToggleGroup
        type="multiple"
        variant="outline"
        size="sm"
        value={selected.length === 0 ? [EVERYONE] : selected}
        onValueChange={(next) => {
          // Pressing "Everyone" clears the named travellers; pressing a name
          // releases "Everyone". Pressing "Everyone" again leaves it on — it
          // is what an empty selection means.
          const choseEveryone = next.includes(EVERYONE) && selected.length > 0;
          onChange(choseEveryone ? [] : next.filter((id) => id !== EVERYONE));
        }}
      >
        {/* `flex-none`: the group item is `flex-1 min-w-0` for segmented
            controls, which in a wrapping row of chips never wraps — every
            chip shrank to a share of one line and the names printed over
            each other. A chip is as wide as its name. */}
        <ToggleGroupItem value={EVERYONE} className="flex-none px-3">
          {allLabel}
        </ToggleGroupItem>
        {travellers.map((t) => (
          <ToggleGroupItem key={t.id} value={t.id} className="flex-none px-3">
            {t.name}
          </ToggleGroupItem>
        ))}
      </ToggleGroup>
      <Text variant="small">{hint}</Text>
    </FieldSet>
  );
}
