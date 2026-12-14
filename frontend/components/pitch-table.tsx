import { memo, useEffect, useRef } from "react";
import { cn } from "@/lib/utils";
import { formatPitchTime, isInZone } from "@/lib/pitches";
import type { Pitch } from "@/lib/types";

const HOT_VELOCITY_MPH = 96;

// Rows keep object identity across realtime merges, so only new rows re-render.
const PitchRow = memo(function PitchRow({
  pitch,
  number,
  showPitcher,
  selected,
  onSelect,
}: {
  pitch: Pitch;
  number: number | undefined;
  showPitcher: boolean;
  selected: boolean;
  onSelect?: (id: string | null) => void;
}) {
  const hot = (pitch.speed_mph ?? 0) >= HOT_VELOCITY_MPH;
  const inZone = isInZone(pitch);

  return (
    <tr
      aria-current={selected ? "true" : undefined}
      // Also receives the clicks of the button in the first cell, including its Enter and Space.
      onClick={onSelect && (() => onSelect(selected ? null : pitch.unique_id))}
      className={cn(
        "border-b border-border/60 last:border-0 transition-colors hover:bg-secondary/30",
        onSelect && "group cursor-pointer hover:bg-secondary/60",
        selected && "bg-accent/15 hover:bg-accent/20 [&>td:first-child]:shadow-[inset_3px_0_0_var(--accent)]",
      )}
    >
      <td className="px-4 py-3 text-right font-mono tabular-nums text-muted-foreground">
        {onSelect ? (
          <button
            type="button"
            aria-label={`Show pitch #${number ?? "--"} on the plot`}
            aria-pressed={selected}
            className="cursor-pointer rounded-sm px-1 underline-offset-4 group-hover:text-foreground group-hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            {number ?? "--"}
          </button>
        ) : (
          (number ?? "--")
        )}
      </td>
      <td className="px-4 py-3 font-mono text-xs tabular-nums text-muted-foreground">
        <time dateTime={pitch.timestamp ?? pitch.created_at}>
          {formatPitchTime(pitch.timestamp ?? pitch.created_at)}
        </time>
      </td>
      {showPitcher && <td className="px-4 py-3 font-medium">{pitch.pitcher_full_name}</td>}
      <td className="px-4 py-3">
        <span className="inline-flex items-center rounded-md border border-border bg-secondary/50 px-2 py-0.5 text-xs font-medium">
          {pitch.pitch_type}
        </span>
      </td>
      <td className={cn("px-4 py-3 text-right font-mono font-semibold tabular-nums", hot && "text-red-500")}>
        {pitch.speed_mph !== null ? pitch.speed_mph.toFixed(1) : "--"}
      </td>
      <td className="px-4 py-3">
        <span
          className={cn(
            "inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wider",
            inZone ? "bg-emerald-500/10 text-emerald-500" : "bg-secondary/60 text-muted-foreground",
          )}
        >
          {pitch.zone_eval}
        </span>
      </td>
    </tr>
  );
});

export function PitchTable({
  pitches,
  pitchNumbers,
  showPitcher = true,
  selectedId,
  onSelect,
}: {
  pitches: readonly Pitch[];
  /** unique_id → the pitcher's pitch number. */
  pitchNumbers: ReadonlyMap<string, number>;
  showPitcher?: boolean;
  /** unique_id of the row to highlight and scroll to. */
  selectedId?: string | null;
  /** Makes the rows selectable; must be stable so rows stay memoised. */
  onSelect?: (id: string | null) => void;
}) {
  const regionRef = useRef<HTMLDivElement>(null);

  // Scroll only the log (scrollIntoView would move the page too), and only when the selection changes,
  // so live updates don't pull the reader back.
  useEffect(() => {
    const region = regionRef.current;
    const row = region?.querySelector('tr[aria-current="true"]');
    if (!region || !row) return;
    const rowBox = row.getBoundingClientRect();
    const top = region.getBoundingClientRect().top + region.clientTop;
    const headerBottom = top + (region.querySelector("th")?.offsetHeight ?? 0);
    const bottom = top + region.clientHeight;
    if (rowBox.top < headerBottom) region.scrollTop -= headerBottom - rowBox.top;
    else if (rowBox.bottom > bottom) region.scrollTop += rowBox.bottom - bottom;
  }, [selectedId]);

  if (pitches.length === 0) {
    return (
      <div className="rounded-lg border border-dashed p-8 text-center text-muted-foreground">
        Waiting for stream data...
      </div>
    );
  }

  return (
    // Fixed height so the list scrolls inside the card; focusable so keyboard users can scroll it.
    <div
      ref={regionRef}
      role="region"
      aria-label="Pitch log"
      tabIndex={0}
      className="max-h-128 overflow-auto rounded-lg border border-border bg-card shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      <table className="w-full whitespace-nowrap text-sm">
        {/* Sticky cells need their own opaque background and divider; row borders don't travel with them. */}
        <thead className="[&_th]:sticky [&_th]:top-0 [&_th]:bg-secondary [&_th]:shadow-[inset_0_-1px_0_var(--border)]">
          <tr className="text-left text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
            <th className="px-4 py-3 text-right">Pitch #</th>
            <th className="w-28 px-4 py-3">Time (ET)</th>
            {showPitcher && <th className="px-4 py-3">Pitcher</th>}
            <th className="px-4 py-3">Type</th>
            <th className="px-4 py-3 text-right">Velo</th>
            <th className="px-4 py-3">Zone</th>
          </tr>
        </thead>
        <tbody>
          {pitches.map((p) => (
            <PitchRow
              key={p.unique_id}
              pitch={p}
              number={pitchNumbers.get(p.unique_id)}
              showPitcher={showPitcher}
              selected={p.unique_id === selectedId}
              onSelect={onSelect}
            />
          ))}
        </tbody>
      </table>
    </div>
  );
}
