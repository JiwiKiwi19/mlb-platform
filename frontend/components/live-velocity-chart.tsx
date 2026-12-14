"use client";

import Link from "next/link";
import { PitcherView, PitchTypeBreakdown, usePitcherGroups, VelocityMetrics } from "@/components/live";
import { useLivePitches } from "@/components/providers/live-pitches-provider";
import { VelocityChart } from "@/components/velocity-chart";
import { pitcherKey } from "@/lib/pitchers";

/** Overview widget: the chart of whoever threw the newest pitch. */
export function LiveVelocityChart() {
  const { pitches } = useLivePitches();
  const groups = usePitcherGroups();
  const current = pitches.length ? groups.find((g) => g.key === pitcherKey(pitches[0])) : undefined;

  return (
    <>
      <p className="text-[11px] font-semibold uppercase tracking-wider text-accent">Velocity Trend</p>
      <div className="mb-4 mt-1 flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="font-display text-xl font-semibold">
          {current ? `${current.name} · Pitch Speed` : "Pitch Speed"}
        </h2>
        <Link href="/velocity" className="text-sm text-accent hover:underline">
          All pitchers
        </Link>
      </div>
      <VelocityChart pitches={current?.pitches ?? []} />
    </>
  );
}

export function VelocityView({ basePath, selected }: { basePath: string; selected?: string }) {
  return (
    <PitcherView basePath={basePath} selected={selected}>
      {(group) => (
        <>
          <VelocityMetrics stats={group.stats} />
          <section className="rounded-xl border border-border bg-card p-5 shadow-card">
            <h2 className="font-display mb-4 text-xl font-semibold">{group.name}</h2>
            <VelocityChart pitches={group.pitches} />
          </section>
          <PitchTypeBreakdown stats={group.stats} />
        </>
      )}
    </PitcherView>
  );
}
