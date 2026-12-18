"use client";

import { useState } from "react";

import { cn } from "@/lib/utils";

/**
 * A channel's picture over its initial. The initial is drawn first and the
 * picture laid on it, so one YouTube refuses or a blocker drops leaves the
 * letter instead of a gap; `no-referrer` because its image host turns some
 * requests away by where they come from.
 */
export function ChannelAvatar({
  title,
  src,
  className,
}: {
  title: string;
  src: string | null;
  className?: string;
}): React.ReactElement {
  const [failed, setFailed] = useState(false);
  return (
    <span
      aria-hidden
      className={cn(
        "relative flex size-8 shrink-0 items-center justify-center overflow-hidden rounded-full bg-foreground/10 text-sm font-medium text-muted-foreground",
        className
      )}
    >
      {(Array.from(title)[0] ?? "").toUpperCase()}
      {src && !failed && (
        // eslint-disable-next-line @next/next/no-img-element -- YouTube's own avatar CDN, already a small square.
        <img
          src={src}
          alt=""
          loading="lazy"
          decoding="async"
          referrerPolicy="no-referrer"
          onError={() => setFailed(true)}
          className="absolute inset-0 size-full object-cover"
        />
      )}
    </span>
  );
}
