"use client";

import { useState } from "react";
import { Pizza, Scissors } from "lucide-react";

import type { IntegrationDefinition } from "@/lib/integrations/catalog";
import { cn } from "@/lib/utils";

const SIZE = { sm: "size-10 rounded-lg p-1", md: "size-12 rounded-xl p-1.5" } as const;

/**
 * The business's logo on a tile, or its kind's icon when it has none or the
 * image does not load (the logo is the business's own file, on its own site).
 * `icon` shows only the kind's icon: the logo belongs to the integration's own
 * page, and lists and the dashboard keep to the app's icons.
 */
export function IntegrationLogo({
  definition,
  size = "md",
  icon = false,
  className,
}: {
  definition: IntegrationDefinition;
  size?: keyof typeof SIZE;
  icon?: boolean;
  className?: string;
}): React.ReactElement {
  const [failed, setFailed] = useState(false);
  const Fallback = definition.provider.kind === "papajohns-order" ? Pizza : Scissors;
  const logo = icon ? undefined : definition.logo;
  return (
    <span
      className={cn(
        "flex shrink-0 items-center justify-center overflow-hidden bg-muted ring-1 ring-border",
        SIZE[size],
        logo?.wide && !failed && (size === "md" ? "w-24" : "w-20"),
        className
      )}
      aria-hidden="true"
    >
      {logo && !failed ? (
        // eslint-disable-next-line @next/next/no-img-element -- the business's own small logo, on its own site.
        <img
          src={logo.src}
          alt=""
          className={cn("size-full object-contain", logo.mono && "dark:invert")}
          loading="lazy"
          decoding="async"
          referrerPolicy="no-referrer"
          onError={() => setFailed(true)}
        />
      ) : (
        <Fallback className="size-1/2 text-muted-foreground" />
      )}
    </span>
  );
}
