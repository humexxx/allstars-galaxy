import { cn } from "@/lib/utils";

/**
 * A spreadsheet's mark, in the green a Google Sheet is known by. The colour is
 * the file type's identity, so it does not follow the theme; `muted` drops it
 * for a sheet that cannot be read right now.
 */
export function GoogleSheetsMark({
  className,
  muted = false,
}: {
  className?: string;
  muted?: boolean;
}): React.ReactElement {
  return (
    <svg viewBox="0 0 16 16" aria-hidden="true" className={cn("size-4 shrink-0", className)}>
      <path
        d="M4 1h5.5L13 4.5V14a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V2a1 1 0 0 1 1-1Z"
        className={muted ? "fill-muted-foreground/60" : "fill-[#0f9d58]"}
      />
      <path d="M9.5 1 13 4.5H10a.5.5 0 0 1-.5-.5V1Z" className="fill-black/25" />
      <path
        d="M5.25 7.25h5.5v4.5h-5.5v-4.5Zm0 2.25h5.5M8 7.25v4.5"
        fill="none"
        stroke="white"
        strokeWidth="0.9"
      />
    </svg>
  );
}
