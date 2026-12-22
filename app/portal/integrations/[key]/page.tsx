import { Text } from "@/components/ui/typography";
import { PhoneHeader } from "@/components/portal/phone-header";
import { cache, Suspense } from "react";
import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";

import { AccountConnection } from "@/components/integrations/account-connection";
import { AddIntegrationButton } from "@/components/integrations/add-integration-button";
import { BarbershopBooking } from "@/components/integrations/barbershop-booking";
import { FoodOrder } from "@/components/integrations/food-order";
import { FOOD_FAVORITES_SLOT } from "@/components/integrations/slots";
import { BarbershopTabs } from "@/components/integrations/barbershop-tabs";
import { IntegrationLogo } from "@/components/integrations/integration-logo";
import { CurrentFoodOrder } from "@/components/integrations/current-food-order";
import { FoodHistorySummary, FoodNextReward, FoodStoreCard } from "@/components/integrations/food-side-cards";
import { FoodRewards, FoodRewardsSkeleton } from "@/components/integrations/food-rewards";
import { PastFoodOrders, PastFoodOrdersSkeleton } from "@/components/integrations/past-food-orders";
import { ShopLocation } from "@/components/integrations/shop-location";
import { ShopPicker } from "@/components/integrations/shop-picker";
import { PastAppointments, PastAppointmentsSkeleton } from "@/components/integrations/past-appointments";
import { UpcomingAppointments } from "@/components/integrations/upcoming-appointments";
import { BookingCardSkeleton, FoodOrderCardSkeleton, SideCardSkeleton } from "@/components/integrations/integration-skeletons";
import { PageHeader } from "@/components/portal/page-header";
import { PortalPageContainer } from "@/components/portal/page-container";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { EmptyState } from "@/components/ui/empty-state";
import {
  getIntegrationDefinition,
  getIntegrationGroup,
  integrationsInGroup,
  type IntegrationDefinition,
  type IntegrationKey,
} from "@/lib/integrations/catalog";
import {
  bookingWindow,
  getBookingServices,
  getPastAppointments,
  getUserIntegration,
  listUserIntegrations,
} from "@/lib/services/integrations-service";
import {
  getActiveFoodOrder,
  getFoodOrderSetup,
  getFoodPoints,
  getPastFoodOrders,
  getUsualOrderPoints,
  FOOD_ORDERS_SHOWN,
  ordersEnabled,
} from "@/lib/services/food-order-service";
import { getRequestTimeZone } from "@/lib/utils/request-today";
import { requireModulePage } from "@/lib/services/module-access-service";
import { Refusal } from "@/lib/errors/refusal";
import type {
  BookingServiceOption,
  FoodOrderSetup,
  FoodPoints as FoodPointsData,
  PastAppointment,
  PastFoodOrder,
} from "@/types/integrations";

type Params = { params: Promise<{ key: string }>; searchParams: Promise<{ shop?: string | string[]; tab?: string | string[] }> };

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const { key } = await params;
  const name = getIntegrationGroup(key)?.name ?? getIntegrationDefinition(key)?.name;
  return { title: name ? `${name} · Integrations` : "Integrations" };
}

function Header({
  title,
  description,
  logo,
}: {
  title: string;
  description: string;
  logo?: IntegrationDefinition;
}): React.ReactElement {
  return (
    <>
      <PhoneHeader back={{ href: "/portal/integrations", label: "Integrations" }} title={title} heading />
      <PageHeader
        className="max-md:hidden"
        title={
          logo ? (
            <span className="flex items-center gap-3">
              <IntegrationLogo definition={logo} />
              {title}
            </span>
          ) : (
            title
          )
        }
        description={description}
        back={{ href: "/portal/integrations", label: "Integrations" }}
      />
      {/* The top bar has the name on a phone; this line it has no room for. */}
      <Text variant="muted" className="md:hidden">
        {description}
      </Text>
    </>
  );
}

export default async function IntegrationPage({ params, searchParams }: Params): Promise<React.ReactElement> {
  const ctx = await requireModulePage("integrations");
  const { key: requested } = await params;
  const group = getIntegrationGroup(requested);
  if (!group) {
    const def = getIntegrationDefinition(requested);
    if (!def) notFound();
    // A shop of a group lives on the group's page, with the shop picked.
    if (def.group) redirect(`/portal/integrations/${def.group}?shop=${encodeURIComponent(def.key)}`);
    const { tab } = await searchParams;
    return (
      <SingleIntegration
        def={def}
        userId={ctx.effectiveUserId}
        impersonating={ctx.isImpersonating}
        tab={typeof tab === "string" ? tab : undefined}
      />
    );
  }

  const shops = integrationsInGroup(group.key);
  const wanted = (await searchParams).shop;
  const added = (await listUserIntegrations(ctx.effectiveUserId)).filter((i) => shops.some((s) => s.key === i.key));
  // The shop asked for, else the one the account uses, else the first the app books with.
  const def =
    shops.find((s) => s.key === wanted) ??
    shops.find((s) => added.some((i) => i.key === s.key && i.connected)) ??
    shops.find((s) => added.some((i) => i.key === s.key)) ??
    shops[0];
  if (!def) notFound();
  const key = def.key as IntegrationKey;
  const integration = added.find((i) => i.key === key) ?? null;

  const picker = (
    <ShopPicker
      groupKey={group.key}
      shops={shops.map((s) => ({ key: s.key, name: s.name, location: s.location }))}
      selected={key}
    />
  );
  const location = def.place ? <ShopLocation definition={{ ...def, place: def.place }} /> : null;

  return (
    <PortalPageContainer>
      <Header title={group.name} description={group.description} logo={def} />
      {!integration ? (
        <BarbershopTabs history={null} picker={picker} aside={location}>
          <EmptyState
            title={`Book at ${def.name}`}
            description={`Add it to book from here. Next you connect the ${def.accountLabel} you use on the shop's “Agenda ahora” page.`}
            action={<AddIntegrationButton integrationKey={key} />}
          />
        </BarbershopTabs>
      ) : (
        <BarbershopTabs
          picker={picker}
          connected={integration.connected}
          account={<AccountConnection definition={def} integration={integration} />}
          aside={location}
          // Read with the owner's own sign-in, so never for an admin looking at the account.
          history={
            integration.connected && !ctx.isImpersonating ? (
              <Suspense fallback={<PastAppointmentsSkeleton />}>
                <PastAppointmentsPanel userId={ctx.effectiveUserId} integrationKey={key} />
              </Suspense>
            ) : null
          }
        >
          <UpcomingAppointments integrationKey={key} appointments={integration.upcoming} readOnly={ctx.isImpersonating} />
          {/* The shop answers slowly; the header and the account card do not wait for it. */}
          <Suspense fallback={<BookingCardSkeleton />}>
            <BookingPanel integrationKey={key} connected={integration.connected} />
          </Suspense>
        </BarbershopTabs>
      )}
    </PortalPageContainer>
  );
}

/** An integration that is not one shop of a group: Papa John's. */
async function SingleIntegration({
  def,
  userId,
  impersonating,
  tab,
}: {
  def: IntegrationDefinition;
  userId: string;
  impersonating: boolean;
  tab?: string;
}): Promise<React.ReactElement> {
  const key = def.key as IntegrationKey;
  const integration = await getUserIntegration(userId, key);
  const header = <Header title={def.name} description={`${def.location} · ${def.description}`} logo={def} />;

  if (!integration) {
    return (
      <PortalPageContainer>
        {header}
        <EmptyState
          title="Not added yet"
          description="Add it to your integrations to connect your account and use it from here."
          action={<AddIntegrationButton integrationKey={key} />}
        />
      </PortalPageContainer>
    );
  }

  // Read with the owner's own sign-in, so never for an admin looking at the account.
  const live = integration.connected && !impersonating;
  // Read up front: whether there is an order under way decides whether the Current tab exists.
  const active = live
    ? await getActiveFoodOrder(userId, key).catch((err: unknown) => {
        if (!(err instanceof Refusal)) console.error("[integrations] papa john's active order unavailable:", err);
        return null;
      })
    : null;
  const timeZone = active ? ((await getRequestTimeZone()) ?? undefined) : undefined;
  return (
    <PortalPageContainer>
      {header}
      <BarbershopTabs
        main="order"
        connected={integration.connected}
        account={<AccountConnection definition={def} integration={integration} />}
        initialTab={tab}
        current={active ? <CurrentFoodOrder order={active} timeZone={timeZone} /> : null}
        sides={
          live
            ? {
                ...(active && {
                  current: (
                    <Suspense fallback={<SideCardSkeleton />}>
                      <FoodStorePanel userId={userId} integrationKey={key} />
                    </Suspense>
                  ),
                }),
                history: (
                  <Suspense fallback={<SideCardSkeleton />}>
                    <FoodHistorySummaryPanel userId={userId} integrationKey={key} />
                  </Suspense>
                ),
                points: (
                  <Suspense fallback={<SideCardSkeleton />}>
                    <FoodNextRewardPanel userId={userId} integrationKey={key} />
                  </Suspense>
                ),
              }
            : undefined
        }
        aside={
          live ? (
            // The order card draws its favourites here, so a favourite can fill the order in.
            <div id={FOOD_FAVORITES_SLOT} className="flex flex-col gap-6">
              <Suspense
                fallback={
                  <div className="not-only:hidden">
                    <SideCardSkeleton />
                  </div>
                }
              >
                <FoodFavoritesPlaceholder userId={userId} integrationKey={key} />
              </Suspense>
            </div>
          ) : null
        }
        points={
          live ? (
            <Suspense fallback={<FoodRewardsSkeleton />}>
              <FoodRewardsPanel userId={userId} integrationKey={key} />
            </Suspense>
          ) : null
        }
        history={
          live ? (
            <Suspense fallback={<PastFoodOrdersSkeleton />}>
              <PastFoodOrdersPanel userId={userId} integrationKey={key} />
            </Suspense>
          ) : null
        }
      >
        <Suspense fallback={<FoodOrderCardSkeleton />}>
          <FoodOrderPanel userId={userId} integrationKey={key} connected={integration.connected} impersonating={impersonating} />
        </Suspense>
      </BarbershopTabs>
    </PortalPageContainer>
  );
}

/**
 * One read of the order setup per request: the order card and the delivery
 * map both need it, and each read signs in and asks Papa John's three times.
 */
const foodOrderSetup = cache(getFoodOrderSetup);
/** The History tab and its summary read the same record, the Points tab and its side the same points. */
const pastFoodOrders = cache(getPastFoodOrders);
const allFoodPoints = cache(async (userId: string, key: IntegrationKey): Promise<FoodPointsData> => {
  const setup = await foodOrderSetup(userId, key).catch((): FoodOrderSetup | null => null);
  return getFoodPoints(userId, key, setup?.menu, { all: true });
});

/**
 * Holds the favourites' place until the order card draws them, and only when
 * the setup they come from loaded: when it failed nothing will ever replace it.
 */
async function FoodFavoritesPlaceholder({
  userId,
  integrationKey,
}: {
  userId: string;
  integrationKey: IntegrationKey;
}): Promise<React.ReactElement | null> {
  const setup = await foodOrderSetup(userId, integrationKey).catch((): FoodOrderSetup | null => null);
  return setup ? (
    <div className="not-only:hidden">
      <SideCardSkeleton />
    </div>
  ) : null;
}

async function FoodStorePanel({ userId, integrationKey }: { userId: string; integrationKey: IntegrationKey }): Promise<React.ReactElement | null> {
  const setup = await foodOrderSetup(userId, integrationKey).catch((): FoodOrderSetup | null => null);
  return setup?.store ? <FoodStoreCard store={setup.store} /> : null;
}

async function FoodHistorySummaryPanel({
  userId,
  integrationKey,
}: {
  userId: string;
  integrationKey: IntegrationKey;
}): Promise<React.ReactElement | null> {
  const orders = await pastFoodOrders(userId, integrationKey).catch((): PastFoodOrder[] | null => null);
  if (!orders) return null;
  const timeZone = (await getRequestTimeZone()) ?? undefined;
  return <FoodHistorySummary orders={orders} shownAtMost={FOOD_ORDERS_SHOWN} timeZone={timeZone} />;
}

async function FoodNextRewardPanel({ userId, integrationKey }: { userId: string; integrationKey: IntegrationKey }): Promise<React.ReactElement> {
  const [points, usualPoints] = await Promise.all([
    allFoodPoints(userId, integrationKey).catch((): FoodPointsData | null => null),
    getUsualOrderPoints(userId, integrationKey).catch((): number | null => null),
  ]);
  return <FoodNextReward points={points} usualPoints={usualPoints} />;
}

async function FoodRewardsPanel({ userId, integrationKey }: { userId: string; integrationKey: IntegrationKey }): Promise<React.ReactElement> {
  let points: FoodPointsData | null = null;
  try {
    points = await allFoodPoints(userId, integrationKey);
  } catch (err) {
    if (!(err instanceof Refusal)) console.error("[integrations] papa points unavailable:", err);
  }
  return <FoodRewards points={points} />;
}

async function PastFoodOrdersPanel({
  userId,
  integrationKey,
}: {
  userId: string;
  integrationKey: IntegrationKey;
}): Promise<React.ReactElement> {
  let orders: PastFoodOrder[] | null = null;
  let problem: string | undefined;
  try {
    orders = await pastFoodOrders(userId, integrationKey);
  } catch (err) {
    if (err instanceof Refusal) problem = err.message;
    else console.error("[integrations] papa john's orders unavailable:", err);
  }
  return <PastFoodOrders orders={orders} problem={problem} />;
}

async function FoodOrderPanel({
  userId,
  integrationKey,
  connected,
  impersonating,
}: {
  userId: string;
  integrationKey: IntegrationKey;
  connected: boolean;
  impersonating: boolean;
}): Promise<React.ReactElement> {
  if (!connected) {
    return (
      <Alert>
        <AlertTitle>Connect your Papa John&apos;s account</AlertTitle>
        <AlertDescription>
          Your addresses and the store that delivers to you come from your account. Connect it to set up your order.
        </AlertDescription>
      </Alert>
    );
  }
  if (impersonating) {
    return (
      <Alert>
        <AlertTitle>Only the account owner can order</AlertTitle>
        <AlertDescription>The order is read and placed with their own Papa John&apos;s account.</AlertDescription>
      </Alert>
    );
  }
  let setup: FoodOrderSetup | null = null;
  let problem = "Papa John's is unreachable right now. Try again in a few minutes.";
  try {
    setup = await foodOrderSetup(userId, integrationKey);
  } catch (err) {
    if (err instanceof Refusal) problem = err.message;
    else console.error("[integrations] papa john's unavailable:", err);
  }
  return setup ? (
    <FoodOrder integrationKey={integrationKey} setup={setup} ordersEnabled={ordersEnabled()} />
  ) : (
    <Alert variant="destructive">
      <AlertTitle>Papa John&apos;s did not answer</AlertTitle>
      <AlertDescription>{problem}</AlertDescription>
    </Alert>
  );
}

async function PastAppointmentsPanel({
  userId,
  integrationKey,
}: {
  userId: string;
  integrationKey: IntegrationKey;
}): Promise<React.ReactElement> {
  let appointments: PastAppointment[] | null = null;
  let problem: string | undefined;
  try {
    appointments = await getPastAppointments(userId, integrationKey);
  } catch (err) {
    // A refusal is the owner's to fix (a changed password, a sign-in that no longer opens).
    if (err instanceof Refusal) problem = err.message;
    else console.error("[integrations] past appointments unavailable:", err);
  }
  return <PastAppointments appointments={appointments} today={bookingWindow(integrationKey).first} problem={problem} />;
}

async function BookingPanel({
  integrationKey,
  connected,
}: {
  integrationKey: IntegrationKey;
  connected: boolean;
}): Promise<React.ReactElement> {
  let services: BookingServiceOption[] | null = null;
  try {
    services = await getBookingServices(integrationKey);
  } catch (err) {
    console.error("[integrations] services unavailable:", err);
  }
  return services ? (
    <BarbershopBooking
      integrationKey={integrationKey}
      services={services}
      bookingWindow={bookingWindow(integrationKey)}
      connected={connected}
    />
  ) : (
    <Alert variant="destructive">
      <AlertTitle>The barbershop did not answer</AlertTitle>
      <AlertDescription>Its booking system is unreachable right now. Try again in a few minutes.</AlertDescription>
    </Alert>
  );
}
