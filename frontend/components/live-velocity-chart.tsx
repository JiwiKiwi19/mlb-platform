"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { PitcherView, PitchTypeBreakdown, usePitcherGroups, VelocityMetrics } from "@/components/live";
import { useLivePitches } from "@/components/providers/live-pitches-provider";
import { VelocityChart } from "@/components/velocity-chart";
import { pitcherKey, type PitcherGroup } from "@/lib/pitchers";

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

/** One pitcher's metrics and chart; the peak card highlights the peak pitches on the chart. */
function PitcherVelocity({ group }: { group: PitcherGroup }) {
  const [peakShown, setPeakShown] = useState(false);
  const chartRef = useRef<HTMLElement>(null);

  useEffect(() => {
    if (!peakShown) return;
    // "nearest" leaves the page where it is when the chart is already in view.
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    chartRef.current?.scrollIntoView({ block: "nearest", behavior: reduced ? "instant" : "smooth" });

    const onKeyDown = (event: KeyboardEvent) => {
      // defaultPrevented: an open dialog (the mobile sidebar) used this Escape to close itself.
      if (event.key === "Escape" && !event.defaultPrevented) setPeakShown(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [peakShown]);

  return (
    <>
      <VelocityMetrics stats={group.stats} peakShown={peakShown} onTogglePeak={() => setPeakShown((on) => !on)} />
      {/* scroll-mt clears the sticky header. */}
      <section ref={chartRef} className="scroll-mt-16 rounded-xl border border-border bg-card p-5 shadow-card">
        <h2 className="font-display mb-4 text-xl font-semibold">{group.name}</h2>
        <VelocityChart pitches={group.pitches} highlightPeak={peakShown} />
      </section>
      <PitchTypeBreakdown stats={group.stats} />
    </>
  );
}

export function VelocityView({ basePath, selected }: { basePath: string; selected?: string }) {
  return (
    <PitcherView basePath={basePath} selected={selected}>
      {/* Keyed so switching pitcher turns the highlight off. */}
      {(group) => <PitcherVelocity key={group.key} group={group} />}
    </PitcherView>
  );
}
