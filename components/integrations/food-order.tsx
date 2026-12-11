"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Minus, PackageCheck, Pencil, Pizza, Plus, Trash2 } from "lucide-react";

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { Field, FieldDescription, FieldGroup, FieldLabel, FieldLegend, FieldSet } from "@/components/ui/field";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Separator } from "@/components/ui/separator";
import { Mono, Text } from "@/components/ui/typography";
import { placeFoodOrderAction, quoteFoodOrderAction, saveFoodOrderSettingsAction } from "@/app/actions/integrations";
import { runAction } from "@/lib/actions/run";
import { formatColones } from "@/lib/integrations/format";
import type { IntegrationKey } from "@/lib/integrations/catalog";
import type {
  FoodMenuOption,
  FoodMenuProduct,
  FoodOrderConfirmation,
  FoodOrderLine,
  FoodOrderQuote,
  FoodOrderSettings,
  FoodOrderSetup,
} from "@/types/integrations";

type Props = {
  integrationKey: IntegrationKey;
  setup: FoodOrderSetup;
  /** False while the server has `PAPAJOHNS_ORDERS_ENABLED` off: everything works but the final send. */
  ordersEnabled: boolean;
};

const lineKey = (l: Pick<FoodOrderLine, "type" | "id">): string => `${l.type}:${l.id}`;

function findOption(menu: FoodMenuProduct[], line: FoodOrderLine): { product: FoodMenuProduct; option: FoodMenuOption } | null {
  for (const product of menu) {
    const option = product.options.find((o) => o.type === line.type && o.id === line.id);
    if (option) return { product, option };
  }
  return null;
}

const PAYMENT_LABEL: Record<FoodOrderSettings["payment"], string> = {
  cash: "Cash at the door",
  card: "Card at the door",
};

/** The usual order, kept once and placed in one click after a priced confirmation. */
export function FoodOrder({ integrationKey, setup, ordersEnabled }: Props): React.ReactElement {
  const router = useRouter();
  const { menu, store, addresses } = setup;
  const [editing, setEditing] = useState(setup.settings.lines.length === 0);
  const [draft, setDraft] = useState<FoodOrderSettings>(setup.settings);
  const [productId, setProductId] = useState<string>("");
  const [optionKey, setOptionKey] = useState<string>("");
  const [quote, setQuote] = useState<FoodOrderQuote | null>(null);
  const [placed, setPlaced] = useState<FoodOrderConfirmation | null>(null);
  const [saving, startSaving] = useTransition();
  const [quoting, startQuoting] = useTransition();
  const [placing, startPlacing] = useTransition();

  const saved = setup.settings;
  const product = menu.find((p) => String(p.productId) === productId) ?? null;
  const option = product?.options.find((o) => lineKey(o) === optionKey) ?? null;
  const pizzas = menu.filter((p) => p.category === "pizza");
  const sides = menu.filter((p) => p.category !== "pizza");

  const setQuantity = (key: string, quantity: number): void =>
    setDraft((d) => ({
      ...d,
      lines: quantity <= 0 ? d.lines.filter((l) => lineKey(l) !== key) : d.lines.map((l) => (lineKey(l) === key ? { ...l, quantity } : l)),
    }));

  const addLine = (): void => {
    if (!option) return;
    setDraft((d) => {
      const existing = d.lines.find((l) => lineKey(l) === lineKey(option));
      return existing
        ? { ...d, lines: d.lines.map((l) => (l === existing ? { ...l, quantity: Math.min(10, l.quantity + 1) } : l)) }
        : { ...d, lines: [...d.lines, { type: option.type, id: option.id, quantity: 1 }] };
    });
    setProductId("");
    setOptionKey("");
  };

  const save = (): void => {
    startSaving(async () => {
      const result = await runAction(saveFoodOrderSettingsAction({ key: integrationKey, ...draft }), {
        success: "Usual order saved",
        failure: "Failed to save the order",
      });
      if (!result.ok) return;
      setEditing(false);
      // A different address can mean a different store, and so a different menu.
      router.refresh();
    });
  };

  const askQuote = (): void => {
    setPlaced(null);
    startQuoting(async () => {
      const result = await runAction(quoteFoodOrderAction(integrationKey), { failure: "Could not price the order" });
      if (result.ok && result.data) setQuote(result.data);
    });
  };

  const place = (): void => {
    if (!quote) return;
    startPlacing(async () => {
      const result = await runAction(placeFoodOrderAction({ key: integrationKey, expectedTotal: quote.total }), {
        success: "Order placed",
        failure: "The order was not placed",
      });
      setQuote(null);
      if (result.ok && result.data) setPlaced(result.data);
    });
  };

  if (addresses.length === 0) {
    return (
      <Alert>
        <AlertTitle>No saved address</AlertTitle>
        <AlertDescription>
          Add your delivery address on papajohns.cr (Perfil → Direcciones), then reload this page.
        </AlertDescription>
      </Alert>
    );
  }

  const shownLines = editing ? draft.lines : saved.lines;
  const address = addresses.find((a) => a.id === (editing ? draft.addressId : saved.addressId)) ?? addresses[0];

  return (
    <Card>
      <CardHeader>
        <CardTitle>{editing ? "Set up your usual order" : "Your usual order"}</CardTitle>
        <CardDescription>
          {store
            ? `Delivered by ${store.name}${store.waitMinutes ? `, about ${store.waitMinutes} min` : ""}. Prices are the store's, delivery included at checkout.`
            : "No Papa John's delivers to this address right now."}
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-6">
        {placed && (
          <Alert>
            <PackageCheck />
            <AlertTitle>Order placed{placed.orderId ? ` · #${placed.orderId}` : ""}</AlertTitle>
            <AlertDescription>
              {formatColones(placed.total)} to {placed.address}, paid at the door. Papa John&apos;s emails you the
              confirmation and tracking.
            </AlertDescription>
          </Alert>
        )}
        {store && !store.open && (
          <Alert>
            <AlertTitle>{store.name} is not delivering right now</AlertTitle>
            <AlertDescription>You can still set up the order and place it when the store opens.</AlertDescription>
          </Alert>
        )}

        <ul className="flex flex-col divide-y" aria-label="Items">
          {shownLines.length === 0 && (
            <li className="py-2">
              <Text className="text-sm text-muted-foreground">Nothing yet. Add your pizzas below.</Text>
            </li>
          )}
          {shownLines.map((line) => {
            const found = findOption(menu, line);
            const key = lineKey(line);
            return (
              <li key={key} className="flex items-center gap-3 py-2">
                <Pizza className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                <div className="min-w-0 flex-1">
                  <Text className="truncate text-sm font-medium">
                    {found ? found.product.name : "No longer on the menu"}
                  </Text>
                  {found && found.option.label !== found.product.name && (
                    <Text className="truncate text-xs text-muted-foreground">{found.option.label}</Text>
                  )}
                </div>
                {editing ? (
                  <div className="flex items-center gap-1">
                    <Button
                      variant="ghost"
                      size="icon-sm"
                      aria-label="One less"
                      onClick={() => setQuantity(key, line.quantity - 1)}
                    >
                      {line.quantity === 1 ? <Trash2 /> : <Minus />}
                    </Button>
                    <Mono className="w-6 text-center text-sm tabular-nums">{line.quantity}</Mono>
                    <Button
                      variant="ghost"
                      size="icon-sm"
                      aria-label="One more"
                      disabled={line.quantity >= 10}
                      onClick={() => setQuantity(key, line.quantity + 1)}
                    >
                      <Plus />
                    </Button>
                  </div>
                ) : (
                  <Mono className="text-sm tabular-nums text-muted-foreground">× {line.quantity}</Mono>
                )}
                {found && (
                  <Mono className="w-20 text-right text-sm tabular-nums">
                    {formatColones(found.option.price * line.quantity)}
                  </Mono>
                )}
              </li>
            );
          })}
        </ul>

        {editing && store && (
          <FieldGroup className="grid grid-cols-1 gap-4 md:grid-cols-5">
            <Field className="md:col-span-2">
              <FieldLabel htmlFor="food-product">Add</FieldLabel>
              <Select
                value={productId}
                onValueChange={(v) => {
                  setProductId(v);
                  const p = menu.find((m) => String(m.productId) === v);
                  setOptionKey(p?.options.length === 1 ? lineKey(p.options[0]) : "");
                }}
              >
                <SelectTrigger id="food-product" className="w-full">
                  <SelectValue placeholder="Pick a pizza or side" />
                </SelectTrigger>
                <SelectContent>
                  {[...pizzas, ...sides].map((p) => (
                    <SelectItem key={p.productId} value={String(p.productId)}>
                      {p.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
            <Field className="md:col-span-2">
              <FieldLabel htmlFor="food-option">Size</FieldLabel>
              <Select value={optionKey} onValueChange={setOptionKey} disabled={!product}>
                <SelectTrigger id="food-option" className="w-full">
                  <SelectValue placeholder="Pick a size" />
                </SelectTrigger>
                <SelectContent>
                  {product?.options.map((o) => (
                    <SelectItem key={lineKey(o)} value={lineKey(o)}>
                      {o.label} · {formatColones(o.price)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
            <div className="flex items-end">
              <Button variant="outline" className="w-full" disabled={!option || draft.lines.length >= 10} onClick={addLine}>
                <Plus data-icon="inline-start" />
                Add
              </Button>
            </div>
          </FieldGroup>
        )}

        <Separator />

        {editing ? (
          <FieldGroup className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <Field>
              <FieldLabel htmlFor="food-address">Deliver to</FieldLabel>
              <Select
                value={draft.addressId ? String(draft.addressId) : ""}
                onValueChange={(v) => setDraft((d) => ({ ...d, addressId: Number(v) }))}
              >
                <SelectTrigger id="food-address" className="w-full">
                  <SelectValue placeholder="Pick an address" />
                </SelectTrigger>
                <SelectContent>
                  {addresses.map((a) => (
                    <SelectItem key={a.id} value={String(a.id)}>
                      {a.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <FieldDescription>Your addresses on papajohns.cr. Add one there to see it here.</FieldDescription>
            </Field>
            <FieldSet>
              <FieldLegend variant="label">Pay</FieldLegend>
              <RadioGroup
                value={draft.payment}
                onValueChange={(v) => setDraft((d) => ({ ...d, payment: v === "card" ? "card" : "cash" }))}
              >
                {(["cash", "card"] as const).map((p) => {
                  const unavailable = store ? !(p === "cash" ? store.cash : store.card) : false;
                  return (
                    <Field key={p} orientation="horizontal" data-disabled={unavailable || undefined}>
                      <RadioGroupItem value={p} id={`food-pay-${p}`} disabled={unavailable} />
                      <FieldLabel htmlFor={`food-pay-${p}`} className="font-normal">
                        {PAYMENT_LABEL[p]}
                        {unavailable ? " (not at this store)" : ""}
                      </FieldLabel>
                    </Field>
                  );
                })}
              </RadioGroup>
            </FieldSet>
          </FieldGroup>
        ) : (
          <dl className="grid grid-cols-1 gap-3 text-sm sm:grid-cols-2">
            <div>
              <dt className="text-muted-foreground">Deliver to</dt>
              <dd className="truncate">{address?.textAddress}</dd>
            </div>
            <div>
              <dt className="text-muted-foreground">Pay</dt>
              <dd>{PAYMENT_LABEL[saved.payment]}</dd>
            </div>
          </dl>
        )}
      </CardContent>
      <CardFooter className="flex-wrap justify-end gap-3">
        {editing ? (
          <>
            {saved.lines.length > 0 && (
              <Button
                variant="ghost"
                disabled={saving}
                onClick={() => {
                  setDraft(saved);
                  setEditing(false);
                }}
              >
                Cancel
              </Button>
            )}
            <Button disabled={saving || draft.lines.length === 0 || !draft.addressId} onClick={save}>
              {saving ? "Saving…" : "Save order"}
            </Button>
          </>
        ) : (
          <>
            <Button variant="ghost" className="mr-auto" onClick={() => setEditing(true)}>
              <Pencil data-icon="inline-start" />
              Edit
            </Button>
            <Button disabled={quoting || !store || !store.open} onClick={askQuote}>
              <Pizza data-icon="inline-start" />
              {quoting ? "Pricing…" : "Order now"}
            </Button>
          </>
        )}
      </CardFooter>

      <AlertDialog open={quote !== null} onOpenChange={(open) => !placing && !open && setQuote(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Place this order?</AlertDialogTitle>
            <AlertDialogDescription>
              {quote ? `${quote.storeName} delivers to ${quote.address}. ${PAYMENT_LABEL[quote.payment]}.` : ""}
            </AlertDialogDescription>
          </AlertDialogHeader>
          {quote && (
            <div className="flex flex-col gap-2 text-sm">
              {quote.lines.map((l) => (
                <div key={lineKey(l)} className="flex justify-between gap-3">
                  <span className="min-w-0 truncate">
                    {l.quantity} × {l.name}
                    {l.detail ? <span className="text-muted-foreground"> · {l.detail}</span> : null}
                  </span>
                  <Mono className="tabular-nums">{formatColones(l.total)}</Mono>
                </div>
              ))}
              <Separator />
              <div className="flex justify-between text-muted-foreground">
                <span>Delivery</span>
                <Mono className="tabular-nums">{formatColones(quote.delivery)}</Mono>
              </div>
              {quote.discount > 0 && (
                <div className="flex justify-between text-muted-foreground">
                  <span>Discount</span>
                  <Mono className="tabular-nums">−{formatColones(quote.discount)}</Mono>
                </div>
              )}
              <div className="flex justify-between font-medium">
                <span>Total</span>
                <Mono className="tabular-nums">{formatColones(quote.total)}</Mono>
              </div>
              {!ordersEnabled && (
                <Text className="text-xs text-muted-foreground">
                  Ordering is switched off on this server, so this is a preview. Nothing will be sent.
                </Text>
              )}
            </div>
          )}
          <AlertDialogFooter>
            <AlertDialogCancel disabled={placing}>Not now</AlertDialogCancel>
            <AlertDialogAction
              disabled={placing || !ordersEnabled}
              onClick={(e) => {
                e.preventDefault();
                place();
              }}
            >
              {placing ? "Placing…" : quote ? `Order for ${formatColones(quote.total)}` : "Order"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Card>
  );
}
