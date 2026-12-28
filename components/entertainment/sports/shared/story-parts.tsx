"use client";

import Image from "next/image";
import Link from "next/link";
import { ExternalLink, Play } from "lucide-react";
import { useState, type ReactNode } from "react";

import { Mono, Text } from "@/components/ui/typography";
import { canResize, storyImageLoader } from "@/lib/sports/story-image";
import { cn } from "@/lib/utils";
import type { NewsStory } from "@/types/sports";

/**
 * A story's way in: our own page for F1's stored wire — shareable, with the
 * rest of the wire under it and the source one tap away — or the source
 * itself, in a new tab, for the rest.
 */
export function StoryLink({
  story,
  className,
  children,
}: {
  story: NewsStory;
  className: string;
  children: ReactNode;
}): React.ReactElement {
  if (story.external) {
    return (
      <a href={story.href} target="_blank" rel="noopener noreferrer" className={className}>
        {children}
      </a>
    );
  }
  return (
    <Link href={story.href} className={className}>
      {children}
    </Link>
  );
}

/**
 * A story's picture, or nothing once it fails to load: the card then reads as
 * the text card a story without a picture already is, not a grey box. A host
 * that resizes serves it at the drawn size; if that fails, the original is
 * tried before giving up.
 */
export function StoryImage({
  story,
  sizes,
  className,
}: {
  story: NewsStory;
  sizes: string;
  className: string;
}): React.ReactElement | null {
  const [stage, setStage] = useState<"resized" | "direct" | "failed">("resized");
  if (!story.image || stage === "failed") return null;
  const resized = stage === "resized" && canResize(story.image.url);
  const fail = (): void => setStage(resized ? "direct" : "failed");
  return (
    <div className={cn("relative overflow-hidden bg-muted", className)}>
      {/* The headline is the link's own text: an alt repeating it is read twice. */}
      <Image
        // A new element for the retry: the failed one still reads as broken.
        key={stage}
        src={story.image.url}
        alt=""
        fill
        sizes={sizes}
        className="object-cover"
        onError={fail}
        // A picture that failed before hydration never fires `onError`.
        ref={(img) => {
          if (img?.complete && img.naturalWidth === 0) fail();
        }}
        // Any other CDN is whatever the provider uses that week; an allowlist
        // would break the day it changes.
        {...(resized ? { loader: storyImageLoader } : { unoptimized: true })}
      />
      {story.kind === "video" && (
        <span className="absolute bottom-1 left-1 inline-flex items-center gap-0.5 rounded-sm bg-black/70 px-1 text-2xs font-medium text-white">
          <Play aria-hidden className="size-2.5 fill-current" />
          Video
        </span>
      )}
    </div>
  );
}

/**
 * When, and — for a story opened at the source — that it leaves the page;
 * with `source`, the site it leaves for, named ahead of the day.
 */
export function StoryFoot({
  story,
  day,
  source = false,
}: {
  story: NewsStory;
  day: string;
  source?: boolean;
}): React.ReactElement {
  return (
    <span className="mt-auto flex min-w-0 items-center gap-1 text-muted-foreground">
      {source && story.external && (
        <Text variant="small" as="span" className="truncate">
          {sourceName(story.href)} ·
        </Text>
      )}
      <Mono className="shrink-0 text-2xs">{day}</Mono>
      {story.external && (
        <>
          <ExternalLink aria-hidden className="size-3" />
          <span className="sr-only">(opens {sourceName(story.href)} in a new tab)</span>
        </>
      )}
    </span>
  );
}

/** "espn.com", "lolesports.com": the site a story leaves for. */
export function sourceName(href: string): string {
  try {
    return new URL(href).hostname.replace(/^www\./, "");
  } catch {
    return "the source";
  }
}
