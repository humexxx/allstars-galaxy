"use client";

import { useRouter } from "next/navigation";

import { Field, FieldLabel } from "@/components/ui/field";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

export type ShopOption = { key: string; name: string; location: string };

/**
 * Which shop of the group the page is about. Picking another opens it; the
 * list holds only the shops the app can book with, one for now.
 */
export function ShopPicker({
  groupKey,
  shops,
  selected,
}: {
  groupKey: string;
  shops: ShopOption[];
  selected: string;
}): React.ReactElement {
  const router = useRouter();
  return (
    <Field className="w-full sm:w-80">
      <FieldLabel htmlFor="shop-picker" className="sr-only">
        Shop
      </FieldLabel>
      <Select
        value={selected}
        onValueChange={(key) => router.push(`/portal/integrations/${groupKey}?shop=${encodeURIComponent(key)}`)}
      >
        <SelectTrigger id="shop-picker" className="w-full">
          <SelectValue placeholder="Pick a shop" />
        </SelectTrigger>
        <SelectContent>
          {shops.map((shop) => (
            <SelectItem key={shop.key} value={shop.key}>
              {shop.name} · {shop.location}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </Field>
  );
}
