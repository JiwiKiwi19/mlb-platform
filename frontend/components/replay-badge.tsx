/** Marks data re-published from a finished game, so it isn't mistaken for a live one. */
export function ReplayBadge({ label = "Replay" }: { label?: string }) {
  return (
    <span className="rounded-md border border-dashed border-foreground/50 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider">
      {label}
    </span>
  );
}
