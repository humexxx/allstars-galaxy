"use client";

import { ThumbBar } from "@/components/portal/thumb-bar";
import { PlaceMap } from "@/components/integrations/place-map";
import { useEffect, useRef, useState, useTransition } from "react";
import { createPortal } from "react-dom";
import { useRouter } from "next/navigation";
import { ExternalLink, MapPinPlus, Minus, PackageCheck, Pencil, Pizza, Plus, RefreshCw, Shuffle, Star, Trash2 } from "lucide-react";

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
import { ConfirmAction } from "@/components/ui/confirm-action";
import { Input } from "@/components/ui/input";
import { EmptyState } from "@/components/ui/empty-state";
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { Field, FieldDescription, FieldGroup, FieldLabel, FieldLegend, FieldSet } from "@/components/ui/field";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Separator } from "@/components/ui/separator";
import { Mono, Text } from "@/components/ui/typography";
import {
  placeFoodOrderAction,
  quoteFoodOrderAction,
  removeFoodFavoriteAction,
  saveFoodFavoriteAction,
  saveFoodOrderSettingsAction,
} from "@/app/actions/integrations";
import { runAction } from "@/lib/actions/run";
import { useIntegrationTab } from "@/components/integrations/barbershop-tabs";
import { FOOD_FAVORITES_SLOT } from "@/components/integrations/slots";
import { formatColones } from "@/lib/integrations/format";
import {
  PAPAJOHNS_SINPE_NUMBER,
  SINPE_ID_KINDS,
  SINPE_ID_LABEL,
  SINPE_ID_PLACEHOLDER,
  formatSinpeId,
  type SinpeIdKind,
} from "@/lib/integrations/sinpe";
import type { IntegrationKey } from "@/lib/integrations/catalog";
import type {
  FoodFavorite,
  FoodMenuOption,
  FoodMenuProduct,
  FoodOrderConfirmation,
  FoodOrderLine,
  FoodOrderQuote,
  FoodOrderSettings,
  FoodOrderSetup,
} from "@/types/integrations";
import { cn } from "@/lib/utils";

/** Where papajohns.cr keeps an account's addresses (its "Perfil" page). */
const PROFILE_URL = "https://www.papajohns.cr/perfil";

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
  sinpe: "SINPE Móvil",
};

const PAYMENTS = ["cash", "card", "sinpe"] as const;

function StepNumber({ n }: { n: number }): React.ReactElement {
  return (
    <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-primary-fill text-xs font-medium text-primary-foreground" aria-hidden="true">
      {n}
    </span>
  );
}

/** The usual order, kept once and placed in one click after a priced confirmation. */
export function FoodOrder({ integrationKey, setup, ordersEnabled }: Props): React.ReactElement {
  const router = useRouter();
  const { menu, store, addresses } = setup;
  // "edit" changes the saved order; "once" changes it for the next order only.
  const [mode, setMode] = useState<"view" | "edit" | "once">(setup.settings.lines.length === 0 ? "edit" : "view");
  const editing = mode !== "view";
  // Kept locally so the card shows the saved order before the refresh lands.
  const [saved, setSaved] = useState<FoodOrderSettings>(setup.settings);
  const [draft, setDraft] = useState<FoodOrderSettings>(setup.settings);
  const [productId, setProductId] = useState<string>("");
  const [optionKey, setOptionKey] = useState<string>("");
  const [quote, setQuote] = useState<{ quote: FoodOrderQuote; once: FoodOrderSettings | null } | null>(null);
  const [placed, setPlaced] = useState<FoodOrderConfirmation | null>(null);
  // The ID a SINPE transfer was made with: held only while the dialog is open, never saved.
  const [sinpeKind, setSinpeKind] = useState<SinpeIdKind>("fisica");
  const [sinpeNumber, setSinpeNumber] = useState("");
  const [favoriteList, setFavorites] = useState<FoodFavorite[]>(setup.settings.favorites);
  const orderCard = useRef<HTMLDivElement>(null);
  const openTab = useIntegrationTab();
  // The page's side column holds the favourites when it has room for them; undefined until mounted.
  const [favoritesSlot, setFavoritesSlot] = useState<HTMLElement | null | undefined>(undefined);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the slot is a DOM node, known only once mounted
    setFavoritesSlot(document.getElementById(FOOD_FAVORITES_SLOT));
  }, []);
  const [saving, startSaving] = useTransition();
  const [quoting, startQuoting] = useTransition();
  const [placing, startPlacing] = useTransition();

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
      if (!result.ok || !result.data) return;
      setSaved(result.data);
      setMode("view");
      // A different address can mean a different store, and so a different menu.
      router.refresh();
    });
  };

  const askQuote = (once: FoodOrderSettings | null): void => {
    setPlaced(null);
    startQuoting(async () => {
      const result = await runAction(quoteFoodOrderAction({ key: integrationKey, order: once ?? undefined }), {
        failure: "Could not price the order",
      });
      if (result.ok && result.data) setQuote({ quote: result.data, once });
    });
  };

  const changeOnce = (): void => {
    setDraft(saved);
    setMode("once");
  };

  const cancelEdit = (): void => {
    setDraft(saved);
    setMode("view");
  };

  const place = (): void => {
    if (!quote) return;
    startPlacing(async () => {
      const result = await runAction(
        placeFoodOrderAction({
          key: integrationKey,
          expectedTotal: quote.quote.total,
          order: quote.once ?? undefined,
          sinpeId: quote.quote.payment === "sinpe" ? { kind: sinpeKind, number: sinpeNumber } : undefined,
        }),
        {
          success: "Order placed",
          failure: "The order was not placed",
        }
      );
      setQuote(null);
      setSinpeNumber("");
      if (!result.ok || !result.data) return;
      setPlaced(result.data);
      if (mode === "once") cancelEdit();
    });
  };

  if (addresses.length === 0) {
    return (
      <EmptyState
        icon={MapPinPlus}
        title="Where should the pizza go?"
        description={
          <>
            Your Papa John’s account has no delivery address yet. Add one in your profile there, under{" "}
            <span className="font-medium text-foreground">Direcciones</span>, then check again here.
          </>
        }
        action={
          <div className="flex flex-wrap justify-center gap-2">
            <Button asChild>
              <a href={PROFILE_URL} target="_blank" rel="noreferrer">
                Add an address on papajohns.cr
                <ExternalLink data-icon="inline-end" />
                <span className="sr-only">(opens in a new tab)</span>
              </a>
            </Button>
            <Button variant="outline" onClick={() => router.refresh()}>
              <RefreshCw data-icon="inline-start" />
              Check again
            </Button>
          </div>
        }
      />
    );
  }

  const shownLines = editing ? draft.lines : saved.lines;
  const q = quote?.quote ?? null;
  const sinpeId = formatSinpeId(sinpeKind, sinpeNumber);
  const address = addresses.find((a) => a.id === (editing ? draft.addressId : saved.addressId)) ?? addresses[0];

  // The order card may be off screen (a phone, the side column below it): take the reader there.
  const revealOrderCard = (): void => {
    requestAnimationFrame(() => {
      const card = orderCard.current;
      if (!card) return;
      const smooth = !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      card.scrollIntoView({ behavior: smooth ? "smooth" : "auto", block: "start" });
      card.querySelector<HTMLElement>("button, [tabindex]:not([tabindex='-1'])")?.focus({ preventScroll: true });
    });
  };

  const favoritesCard = (
    <FoodFavorites
      integrationKey={integrationKey}
      menu={menu}
      saved={saved}
      favorites={favoriteList}
      onFavorites={setFavorites}
      onOrder={(lines) => askQuote({ ...saved, lines })}
      onFill={(lines) => {
        setDraft({ ...saved, lines });
        setMode("once");
        openTab("main");
        revealOrderCard();
      }}
      onMakeUsual={(lines) => {
        setDraft({ ...saved, lines });
        setMode("edit");
        openTab("main");
        revealOrderCard();
      }}
      busy={quoting || saving || placing}
    />
  );

  return (
    <div className="flex flex-col gap-6 *:last:flex-1">
    <Card ref={orderCard}>
      <CardHeader>
        <CardTitle>
          {mode === "once" ? "Change it for this order" : mode === "edit" ? "Set up your usual order" : "Your usual order"}
        </CardTitle>
        <CardDescription>
          {mode === "once" ? "Only this order changes. Your usual order stays as it is. " : ""}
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
              {formatColones(placed.total)} to {placed.address}
              {placed.payment === "sinpe" ? ", paid by SINPE Móvil." : ", paid at the door."} Papa John&apos;s emails you the
              confirmation and tracking.
              {placed.paymentLinked === false &&
                " Papa John's did not confirm it matched your transfer: if the order stays pending, call the store with your receipt."}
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
              <Text variant="muted">Nothing yet. Add your pizzas below.</Text>
            </li>
          )}
          {shownLines.map((line) => {
            const found = findOption(menu, line);
            const key = lineKey(line);
            return (
              <li key={key} className="flex flex-wrap items-center justify-end gap-x-3 gap-y-1 py-2">
                <Pizza className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                <div className={cn("min-w-0 flex-1", editing && "basis-4/5 sm:basis-0")}>
                  <Text weight="medium" className="truncate">
                    {found ? found.product.name : "No longer on the menu"}
                  </Text>
                  {found && found.option.label !== found.product.name && (
                    <Text variant="small" className="truncate">{found.option.label}</Text>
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
              <FieldDescription>
                    Your addresses on papajohns.cr.{" "}
                    <a href={PROFILE_URL} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 underline underline-offset-2">
                      Add another there
                      <ExternalLink className="size-3" aria-hidden="true" />
                      <span className="sr-only">(opens in a new tab)</span>
                    </a>
                    , then come back: it shows here.
                  </FieldDescription>
            </Field>
            <FieldSet>
              <FieldLegend variant="label">Pay</FieldLegend>
              <RadioGroup
                value={draft.payment}
                onValueChange={(v) => setDraft((d) => ({ ...d, payment: PAYMENTS.find((p) => p === v) ?? "cash" }))}
              >
                {PAYMENTS.map((p) => {
                  const unavailable = store ? !store[p] : false;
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
              {draft.payment === "sinpe" && (
                <FieldDescription>
                  When you confirm, you transfer the total from your bank app and give your ID: Papa John&apos;s matches the
                  transfer to the order.
                </FieldDescription>
              )}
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
        {address && (
          <div className="flex flex-col gap-2">
            {/* The address being chosen while editing, the saved one otherwise. */}
            <PlaceMap
              query={`${address.latitude},${address.longitude}`}
              label={`the delivery address, ${address.label}`}
              className="h-48 sm:h-56"
            />
            {store && (
              <Text variant="small">
                From {store.name}
                {store.waitMinutes ? `, about ${store.waitMinutes} min` : ""}
              </Text>
            )}
          </div>
        )}
      </CardContent>
      <CardFooter className="flex-wrap justify-end gap-3">
        {mode === "edit" && (
          <>
            {saved.lines.length > 0 && (
              <Button variant="ghost" disabled={saving} onClick={cancelEdit}>
                Cancel
              </Button>
            )}
            <ThumbBar>
              <Button disabled={saving || draft.lines.length === 0 || !draft.addressId} onClick={save}>
                {saving ? "Saving…" : "Save order"}
              </Button>
            </ThumbBar>
          </>
        )}
        {mode === "once" && (
          <>
            <Button variant="ghost" disabled={quoting} onClick={cancelEdit}>
              Cancel
            </Button>
            <ThumbBar>
              <Button
                disabled={quoting || draft.lines.length === 0 || !draft.addressId || !store || !store.open}
                onClick={() => askQuote(draft)}
              >
                <Pizza data-icon="inline-start" />
                {quoting ? "Pricing…" : "Order this"}
              </Button>
            </ThumbBar>
          </>
        )}
        {mode === "view" && (
          <>
            <Button variant="ghost" onClick={() => setMode("edit")}>
              <Pencil data-icon="inline-start" />
              Edit
            </Button>
            <Button variant="outline" className="mr-auto" onClick={changeOnce}>
              <Shuffle data-icon="inline-start" />
              Change this time
            </Button>
            <ThumbBar>
              <Button disabled={quoting || !store || !store.open} onClick={() => askQuote(null)}>
                <Pizza data-icon="inline-start" />
                {quoting ? "Pricing…" : "Order now"}
              </Button>
            </ThumbBar>
          </>
        )}
      </CardFooter>

      <AlertDialog open={quote !== null} onOpenChange={(open) => !placing && !open && setQuote(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Place this order?</AlertDialogTitle>
            <AlertDialogDescription>
              {q ? `${q.storeName} delivers to ${q.address}. ${PAYMENT_LABEL[q.payment]}.` : ""}
              {quote?.once ? " A one-off change: your usual order stays as it is." : ""}
            </AlertDialogDescription>
          </AlertDialogHeader>
          {q && (
            <div className="flex flex-col gap-2 text-sm">
              {q.lines.map((l) => (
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
                <Mono className="tabular-nums">{formatColones(q.delivery)}</Mono>
              </div>
              {q.discount > 0 && (
                <div className="flex justify-between text-muted-foreground">
                  <span>Discount</span>
                  <Mono className="tabular-nums">−{formatColones(q.discount)}</Mono>
                </div>
              )}
              <div className="flex justify-between font-medium">
                <span>Total</span>
                <Mono className="tabular-nums">{formatColones(q.total)}</Mono>
              </div>
              {q.payment === "sinpe" && (
                <ol className="mt-2 flex flex-col gap-3 rounded-xl bg-muted/40 p-3" aria-label="Pay by SINPE Móvil">
                  <li className="flex gap-3">
                    <StepNumber n={1} />
                    <span>
                      From your bank app, send exactly <Mono className="font-medium">{formatColones(q.total)}</Mono> by SINPE
                      Móvil to <Mono className="font-medium">{PAPAJOHNS_SINPE_NUMBER}</Mono>, Papa John&apos;s number.
                    </span>
                  </li>
                  <li className="flex gap-3">
                    <StepNumber n={2} />
                    <div className="flex min-w-0 flex-1 flex-col gap-2">
                      <span>Enter the ID of the account you paid from.</span>
                      <div className="flex flex-wrap gap-2">
                        <Select
                          value={sinpeKind}
                          onValueChange={(v) => setSinpeKind(SINPE_ID_KINDS.find((k) => k === v) ?? "fisica")}
                        >
                          <SelectTrigger className="w-40" aria-label="ID type">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            {SINPE_ID_KINDS.map((k) => (
                              <SelectItem key={k} value={k}>
                                {SINPE_ID_LABEL[k]}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                        <Input
                          className="min-w-40 flex-1"
                          inputMode="numeric"
                          autoComplete="off"
                          aria-label="ID number"
                          placeholder={SINPE_ID_PLACEHOLDER[sinpeKind]}
                          value={sinpeNumber}
                          onChange={(e) => setSinpeNumber(e.target.value)}
                          aria-invalid={sinpeNumber.length > 0 && sinpeId === null}
                        />
                      </div>
                      <Text variant="small">Only used to match your transfer. It is not saved.</Text>
                    </div>
                  </li>
                  <li className="flex gap-3">
                    <StepNumber n={3} />
                    <span>Complete the order: Papa John&apos;s finds your transfer at the bank and links it.</span>
                  </li>
                </ol>
              )}
              {!ordersEnabled && (
                <Text variant="small">
                  Ordering is switched off on this server, so this is a preview. Nothing will be sent.
                </Text>
              )}
            </div>
          )}
          <AlertDialogFooter>
            <AlertDialogCancel disabled={placing}>Not now</AlertDialogCancel>
            <AlertDialogAction
              disabled={placing || !ordersEnabled || (q?.payment === "sinpe" && sinpeId === null)}
              onClick={(e) => {
                e.preventDefault();
                place();
              }}
            >
              {placing
                ? "Placing…"
                : q?.payment === "sinpe"
                  ? "I've paid, complete order"
                  : q
                    ? `Order for ${formatColones(q.total)}`
                    : "Order"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Card>
    {favoritesSlot === null && favoritesCard}
    {favoritesSlot && createPortal(favoritesCard, favoritesSlot)}
    </div>
  );
}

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
function FoodFavorites({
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
