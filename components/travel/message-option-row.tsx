/** A setting of a message: what it is, a word on what it does, and its control at the end of the row. */
export function OptionRow({
  id,
  label,
  hint,
  children,
}: {
  id: string;
  label: string;
  hint?: string;
  children: React.ReactNode;
}): React.ReactElement {
  return (
    <div className="flex min-h-12 items-center justify-between gap-3 px-3 py-2">
      <div className="flex min-w-0 flex-col">
        {/* The name alone is the control's label; the hint is not read out as part of it. */}
        <label htmlFor={id} className="text-sm font-medium">
          {label}
        </label>
        {hint && <span className="truncate text-xs text-muted-foreground">{hint}</span>}
      </div>
      <div className="shrink-0">{children}</div>
    </div>
  );
}
