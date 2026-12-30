"use client";

import { useState, useTransition } from "react";
import { Pencil, Pizza, Star, Trash2 } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { ConfirmAction } from "@/components/ui/confirm-action";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Text } from "@/components/ui/typography";
import { removeFoodFavoriteAction, saveFoodFavoriteAction } from "@/app/actions/integrations";
import { runAction } from "@/lib/actions/run";
import type { IntegrationKey } from "@/lib/integrations/catalog";
import { findOption } from "@/lib/integrations/food-menu";
import type { FoodFavorite, FoodMenuProduct, FoodOrderLine, FoodOrderSettings } from "@/types/integrations";

/** "2 × Pepperoni · Large, Breadsticks", from the menu the store has today. */
function linesSummary(menu: FoodMenuProduct[], lines: FoodOrderLine[]): string {
  return lines
    .map((line) => {
      const found = findOption(menu, line);
      const name = found ? `${found.product.name}${found.option.label ? ` · ${found.option.label}` : ""}` : "An item off today's menu";
      return line.quantity > 1 ? `${line.quantity} × ${name}` : name;
    })
    .join(", ");
}

/**
 * Orders kept by name: ordered again in one step (priced and confirmed like
 * the usual one, without changing it), or made the usual order. The usual
 * order can be kept as a favourite from here too.
 */
export function FoodFavorites({
  integrationKey,
  menu,
  saved,
  favorites,
  onFavorites,
  onOrder,
  onFill,
  onMakeUsual,
  busy,
}: {
  integrationKey: IntegrationKey;
  menu: FoodMenuProduct[];
  saved: FoodOrderSettings;
  favorites: FoodFavorite[];
  onFavorites: (favorites: FoodFavorite[]) => void;
  onOrder: (lines: FoodOrderLine[]) => void;
  /** Fills the order card in with it, for this time only, to change before ordering. */
  onFill: (lines: FoodOrderLine[]) => void;
  onMakeUsual: (lines: FoodOrderLine[]) => void;
  busy: boolean;
}): React.ReactElement {
  const [name, setName] = useState("");
  const [pending, startTransition] = useTransition();
  const canKeep = saved.lines.length > 0;

  const keep = (e: React.FormEvent): void => {
    e.preventDefault();
    startTransition(async () => {
      const result = await runAction(saveFoodFavoriteAction({ key: integrationKey, name, lines: saved.lines }), {
        success: "Kept as a favourite",
        failure: "Failed to keep the favourite",
      });
      if (!result.ok || !result.data) return;
      onFavorites(result.data);
      setName("");
    });
  };

  const remove = async (id: string): Promise<void> => {
    const result = await runAction(removeFoodFavoriteAction({ key: integrationKey, id }), {
      success: "Favourite removed",
      failure: "Failed to remove the favourite",
    });
    if (result.ok && result.data) onFavorites(result.data);
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle>Favourites</CardTitle>
        <CardDescription>Order one again in one step, or fill the order in with it and change it first.</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        {favorites.length === 0 ? (
          <Text variant="muted">None yet. Keep your usual order as one to start.</Text>
        ) : (
          <ul className="flex flex-col gap-2">
            {favorites.map((favorite) => (
              <li key={favorite.id} className="flex flex-col gap-3 rounded-lg bg-muted/40 p-3">
                <div className="flex items-start gap-3">
                  <Star className="mt-0.5 size-4 shrink-0 text-warning" aria-hidden="true" />
                  <div className="flex min-w-0 flex-1 flex-col">
                    <Text as="span" weight="medium" className="wrap-anywhere">
                      {favorite.name}
                    </Text>
                    <Text as="span" variant="muted" className="wrap-anywhere">
                      {linesSummary(menu, favorite.lines)}
                    </Text>
                  </div>
                  <ConfirmAction
                    title={`Remove “${favorite.name}”?`}
                    description="It leaves your favourites. Your usual order stays as it is."
                    confirmLabel="Remove"
                    onConfirm={() => remove(favorite.id)}
                  >
                    <Button size="icon-sm" variant="ghost" aria-label={`Remove ${favorite.name}`}>
                      <Trash2 />
                    </Button>
                  </ConfirmAction>
                </div>
                <div className="flex flex-wrap gap-2">
                  <Button size="sm" onClick={() => onOrder(favorite.lines)} disabled={busy}>
                    <Pizza data-icon="inline-start" />
                    Order
                  </Button>
                  <Button size="sm" variant="outline" onClick={() => onFill(favorite.lines)} disabled={busy}>
                    <Pencil data-icon="inline-start" />
                    Fill in
                  </Button>
                  <Button size="sm" variant="ghost" onClick={() => onMakeUsual(favorite.lines)} disabled={busy}>
                    Make usual
                  </Button>
                </div>
              </li>
            ))}
          </ul>
        )}
        {canKeep && (
          <form onSubmit={keep} className="flex flex-col gap-2">
            <Field className="flex-1">
              <FieldLabel htmlFor="favorite-name">Keep your usual order as</FieldLabel>
              <Input
                id="favorite-name"
                name="favorite-name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Friday movie night"
                maxLength={40}
                autoComplete="off"
                required
              />
            </Field>
            <Button type="submit" variant="outline" disabled={pending || name.trim() === ""}>
              <Star data-icon="inline-start" />
              {pending ? "Keeping…" : "Keep as favourite"}
            </Button>
          </form>
        )}
      </CardContent>
    </Card>
  );
}
