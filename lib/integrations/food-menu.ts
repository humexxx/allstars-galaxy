import type { FoodMenuOption, FoodMenuProduct, FoodOrderLine } from "@/types/integrations";

export const lineKey = (l: Pick<FoodOrderLine, "type" | "id">): string => `${l.type}:${l.id}`;

export function findOption(menu: FoodMenuProduct[], line: FoodOrderLine): { product: FoodMenuProduct; option: FoodMenuOption } | null {
  for (const product of menu) {
    const option = product.options.find((o) => o.type === line.type && o.id === line.id);
    if (option) return { product, option };
  }
  return null;
}
