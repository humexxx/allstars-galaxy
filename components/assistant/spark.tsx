import { useId, type CSSProperties } from "react";

import { cn } from "@/lib/utils";

/**
 * The assistants' mark: a four-pointed spark in the assistant gradient. It
 * turns while the assistant is working and rests when it is not, so the same
 * shape says both "this is the assistant" and "it is busy".
 */
export function AssistantSpark({
  thinking,
  className,
}: {
  thinking?: boolean;
  className?: string;
}): React.ReactElement {
  // useId carries characters a url(#…) reference cannot.
  const gradient = `spark-${useId().replace(/[^a-zA-Z0-9]/g, "")}`;
  return (
    <svg
      aria-hidden
      viewBox="0 0 24 24"
      data-thinking={thinking ? "true" : undefined}
      className={cn("size-4 shrink-0", thinking && "assistant-spark", className)}
    >
      {/* As a style: a presentation attribute does not resolve var(). */}
      <defs>
        <linearGradient id={gradient} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" style={{ stopColor: "var(--assistant-from)" }} />
          <stop offset="55%" style={{ stopColor: "var(--assistant-via)" }} />
          <stop offset="100%" style={{ stopColor: "var(--assistant-to)" }} />
        </linearGradient>
      </defs>
      <path
        fill={`url(#${gradient})`}
        d="M12 1.5c.4 5.6 4.9 10.1 10.5 10.5-5.6.4-10.1 4.9-10.5 10.5-.4-5.6-4.9-10.1-10.5-10.5 5.6-.4 10.1-4.9 10.5-10.5Z"
      />
    </svg>
  );
}

/** Each thing in a list arrives a beat after the one before it. */
export function stagger(index: number, step = 60): CSSProperties {
  return { animationDelay: `${Math.min(index, 12) * step}ms` };
}
