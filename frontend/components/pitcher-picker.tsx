import Link from "next/link";
import type { PitcherGroup } from "@/lib/pitchers";
import { cn } from "@/lib/utils";

type Props = {
  groups: readonly PitcherGroup[];
  /** Page the cards link to; the pitcher is passed as `?pitcher=`. */
  basePath: string;
  selected?: string;
};

export function PitcherPicker({ groups, basePath, selected }: Props) {
  return (
    <nav aria-label="Pitchers">
      <div className="mb-3 flex items-baseline justify-between gap-2">
        <p className="text-[11px] font-semibold uppercase tracking-wider text-accent">Pitchers this game</p>
        {selected !== undefined && (
          <Link href={basePath} className="text-sm text-accent hover:underline">
            ← All pitchers
          </Link>
        )}
      </div>
      <ul className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
        {groups.map((g) => (
          <li key={g.key}>
            <Link
              href={`${basePath}?pitcher=${encodeURIComponent(g.key)}`}
              aria-current={g.key === selected ? "page" : undefined}
              className={cn(
                "block h-full rounded-xl border bg-card p-5 shadow-card transition-colors hover:border-primary/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                g.key === selected ? "border-primary" : "border-border",
              )}
            >
              <span className="font-display block text-lg font-semibold">{g.name}</span>
              <span className="mt-1 block text-sm tabular-nums text-muted-foreground">
                {g.stats.count} {g.stats.count === 1 ? "pitch" : "pitches"} · Top{" "}
                {g.stats.maxVelocity ? `${g.stats.maxVelocity.toFixed(1)} mph` : "--"}
              </span>
              <span className="mt-3 flex flex-wrap gap-1.5">
                {g.stats.byType.map((t) => (
                  <span
                    key={t.pitchType}
                    className="rounded-md border border-border bg-secondary/50 px-2 py-0.5 text-xs font-medium tabular-nums"
                  >
                    {t.pitchType} {t.count}
                  </span>
                ))}
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
