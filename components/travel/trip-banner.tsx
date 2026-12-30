"use client";

import { useMemo, type RefObject } from "react";
import { CalendarDays, Images, MapPin, Pencil, Share2, Trash2 } from "lucide-react";

import { TravellerBar } from "@/components/travel/traveller-bar";
import { Button } from "@/components/ui/button";
import { Heading, Mono } from "@/components/ui/typography";
import { bannerSlides, type BannerSlide } from "@/lib/travel/banner-slides";
import { formatDateRange } from "@/lib/travel/format";
import type { TripCost } from "@/lib/travel/pricing";
import type { MemberShare } from "@/lib/travel/split";
import { cn } from "@/lib/utils";
import type { TripWithRelations } from "@/types/travel";
import type { TripPreview } from "@/types/travel-assistant";

import { PendingBadge } from "./assistant/pending-preview";
import { BannerDots, BannerSlides, useBannerCarousel } from "./banner-photos";

/**
 * The banner's buttons: dark glass with white text, whatever the photo. The
 * theme's `secondary` is a pale grey with blue text, and over a photograph it
 * read as a stray light patch.
 */
const ON_PHOTO = "bg-black/60 text-white ring-1 ring-white/20 backdrop-blur-sm hover:bg-black/75 hover:text-white dark:hover:bg-black/75";

type TripBannerProps = {
  /** The trip's name, watched by the phone's top bar (`TripBarName`). */
  titleRef: RefObject<HTMLHeadingElement | null>;
  /** The trip as drawn: with the open proposal applied, when there is one. */
  trip: TripWithRelations;
  preview: TripPreview | null;
  /** The open proposal has been applied and is folding away. */
  settling: boolean;
  /** Read-only while a proposal waits. */
  locked: boolean;
  shares: MemberShare[];
  /** The traveller who is the signed-in owner. */
  youId: string | null;
  estimate: TripCost;
  /** What the trip comes to today, while a proposal shows another figure. */
  estimateBefore: TripCost | null;
  selected: string | null;
  onSelect: (memberId: string | null) => void;
  onShare: () => void;
  onEdit: () => void;
  onPhotos: () => void;
  onDelete: () => void;
};

/**
 * The photo hero of a trip's page: who is going, what it costs, its name and
 * dates, and what is done to the trip as a whole.
 *
 * Apart from `TripDetail` because its photos take turns: the turn is state,
 * and held on the page it re-rendered the whole itinerary every five seconds.
 */
export function TripBanner({
  titleRef,
  trip,
  preview,
  settling,
  locked,
  shares,
  youId,
  estimate,
  estimateBefore,
  selected,
  onSelect,
  onShare,
  onEdit,
  onPhotos,
  onDelete,
}: TripBannerProps): React.ReactElement {
  const tripMark = preview?.marks[trip.id];
  const deleting = tripMark === "remove";
  const tripFields = preview?.fields[trip.id] ?? [];

  /** The banner's photos, each with what the open proposal does to it. */
  const slides = useMemo((): BannerSlide[] => {
    // A trip the proposal creates is new all over; marking each slide too
    // would only narrow the rotation to all of them.
    const marks = tripMark === "add" ? {} : (preview?.marks ?? {});
    const coverChanged = tripMark === "change" && Boolean(preview?.fields[trip.id]?.includes("coverPhotoUrl"));
    const removed = (preview?.removed.photos ?? []).filter((p) => !p.itemId);
    return [
      ...bannerSlides(trip).map((slide) => ({
        ...slide,
        mark:
          slide.id === "cover" ? (coverChanged ? ("change" as const) : undefined) : marks[slide.id],
      })),
      ...removed.map((p) => ({
        id: p.id,
        url: p.url,
        alt: p.caption ?? `${trip.title} photo`,
        mark: "remove" as const,
      })),
    ];
  }, [trip, preview, tripMark]);
  const carousel = useBannerCarousel(slides);
  const slide = slides[carousel.index];

  return (
    <header
      inert={locked}
      className={cn(
        "-mx-4 overflow-hidden border-y sm:mx-0 sm:rounded-xl sm:border",
        tripMark === "add" && "animate-in fade-in zoom-in-95 duration-500",
        // Always, not only while marked: the outline fades when the mark
        // goes, and without this it was simply gone in one frame.
        "transition-shadow duration-500",
        (tripMark === "add" || tripMark === "change") && "ring-2 ring-offset-2 ring-offset-background",
        (tripMark === "add" || tripMark === "change") && (settling ? "ring-success" : "ring-primary"),
        deleting && "opacity-60 ring-2 ring-destructive ring-offset-2 ring-offset-background grayscale"
      )}
    >
      <div
        // A band, not a poster: at 21/9 the photo took half a laptop screen
        // and the plan started below the fold. These are floors — the
        // banner still grows when a long name needs it.
        className="relative flex min-h-56 w-full flex-col bg-muted sm:min-h-60 lg:min-h-64"
        // The trip colour under the photo too: it is what shows if the
        // cover link has died.
        style={{ backgroundColor: trip.color }}
        {...carousel.hold}
      >
        <BannerSlides slides={slides} index={carousel.index} />
        {/* Deeper through the middle than it was (/20): a long name runs
            two or three lines up into the photo, and over a snowfield its
            top line was white on pale grey. The controls up top carry
            their own solid surfaces, so the top can stay clear. */}
        <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/40 to-transparent" />
        {/* One flow rather than three overlays pinned to three corners:
            justify-between keeps the controls and the title apart at any
            height, instead of letting them meet in the middle. */}
        {/* In flow, not `absolute inset-0`: pinned over a box of fixed
            height, a long name ("Islandia, Finlandia & Tomorrowland
            Winter: the long way round") pushed the dates out of the bottom
            of the banner on a phone, and the 21/9 box clipped it at
            tablet width. The ratio and the floor are minimums now — the
            banner grows when its words need it. */}
        <div className="relative flex flex-1 flex-col justify-between gap-4 p-4 text-white sm:p-6">
          <div className="flex items-start justify-between gap-2">
          <TravellerBar
            travellers={shares.map((s) => ({
              id: s.memberId,
              name: s.name,
              owedLow: s.owedLow,
              owedHigh: s.owedHigh,
              savedLow: s.savedLow,
              savedHigh: s.savedHigh,
              isYou: s.memberId === youId,
            }))}
            total={estimate.low}
            totalHigh={estimate.high}
            totalBefore={
              estimateBefore &&
              (estimateBefore.low !== estimate.low || estimateBefore.high !== estimate.high)
                ? estimateBefore
                : null
            }
            ghosts={preview?.removed.members.map((m) => ({ id: m.id, name: m.name })) ?? []}
            currency={trip.currency}
            selected={selected}
            onSelect={onSelect}
          />
            {/* A column on a phone. Side by side they took a third of a
                326px banner, and the row they shared with the total and the
                faces had no width left — the manage-travellers button was
                wrapping onto a line of its own. */}
            {/* Labelled and in a row from `md`: a tablet's banner is as wide
                as a laptop's beside the sidebar. On a phone the pill plus
                three labelled buttons ran the delete button off its edge. */}
            <div className="flex shrink-0 gap-2 max-md:hidden">
              {/* Sharing sits with the trip, not in a card down the page:
                  it is something you do to the whole thing, and which
                  traveller is selected changes what the link will show. */}
              {/* The label is the first thing to go on a phone: three
                  labelled buttons crowd a banner that also carries the
                  total, the faces and the title. The icon is unambiguous
                  and the name comes back from `sm` up. */}
              <Button
                size="sm"
                variant="ghost"
                className={ON_PHOTO}
                onClick={onShare}
                aria-label="Share this trip"
              >
                <Share2 />
                <span className="hidden md:inline">Share</span>
              </Button>
              <Button
                size="sm"
                variant="ghost"
                className={ON_PHOTO}
                onClick={onEdit}
                aria-label="Edit this trip"
              >
                <Pencil />
                <span className="hidden md:inline">Edit</span>
              </Button>
              <Button
                size="sm"
                variant="ghost"
                className={ON_PHOTO}
                onClick={onPhotos}
                aria-label="Banner photos"
              >
                <Images />
              </Button>
              {/* Same surface as its neighbours, red only on hover: the
                  tinted \`destructive\` variant is translucent, and over an
                  unknown photograph it disappears. */}
              <Button
                size="sm"
                variant="ghost"
                className={cn(ON_PHOTO, "hover:bg-destructive dark:hover:bg-destructive")}
                onClick={onDelete}
                aria-label="Delete trip"
              >
                <Trash2 />
              </Button>
            </div>
          </div>

          {/* Margins, not a gap: what a proposal adds here (its badge, the
              old name) folds to nothing once applied, and a gap would keep
              its space until the preview let go — the title jumped by it. */}
          <div className="flex flex-col">
            {/* \`hero\`, not \`h1\`: a trip name is long by nature ("Islandia,
                Finlandia & Tomorrowland Winter"), and at the h1's 30px it ran
                to two lines and owned the banner on a phone. */}
            {(tripMark || slide?.mark) && (
              <div className="assistant-leave mb-2 flex flex-wrap gap-2">
                {tripMark && (
                  <PendingBadge mark={tripMark} className="bg-background/90 backdrop-blur-sm" />
                )}
                {slide?.mark && (
                  <PendingBadge
                    mark={slide.mark}
                    label={
                      slide.id === "cover"
                        ? "New cover"
                        : slide.mark === "remove"
                          ? "Removing photo"
                          : "New photo"
                    }
                    className="bg-background/90 backdrop-blur-sm"
                  />
                )}
              </div>
            )}
            <Heading
              level="hero"
              asChild
              className={cn("text-white text-shadow-sm", deleting && "line-through")}
            >
              <h1 ref={titleRef}>{trip.title}</h1>
            </Heading>
            {tripFields.includes("title") && preview?.before && (
              <span className="assistant-was mt-2 block text-sm text-white/70 line-through">{preview.before.title}</span>
            )}
            <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-white/90">
              {trip.destination && (
                <span className="inline-flex items-center gap-1.5">
                  <MapPin className="size-4 shrink-0" /> {trip.destination}
                </span>
              )}
              <span className="inline-flex items-center gap-1.5">
                <CalendarDays className="size-4 shrink-0" />
                <Mono
                  className={cn(
                    (tripFields.includes("startDate") || tripFields.includes("endDate")) &&
                      "assistant-now rounded bg-primary-fill px-1 text-primary-foreground [--now-ink:white]"
                  )}
                >
                  {formatDateRange(trip.startDate, trip.endDate)}
                </Mono>
              </span>
            </div>
            {/* A line of its own, outside the row above. Beside the new
                dates it pushed them to a second line on a phone, and inside
                the row its gap stayed after it folded: either way the page
                jumped when the preview let go. */}
            {(tripFields.includes("startDate") || tripFields.includes("endDate")) && preview?.before && (
              <Mono className="assistant-was mt-1 block text-sm text-white/60 line-through">
                {formatDateRange(preview.before.startDate, preview.before.endDate)}
              </Mono>
            )}
          </div>
        </div>
        <BannerDots slides={slides} index={carousel.index} onShow={carousel.show} />
      </div>
    </header>
  );
}
