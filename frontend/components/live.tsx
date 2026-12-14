"use client";

// Realtime-connected widgets. Each reads from LivePitchesProvider and renders a
// presentational component, so pages stay server components.
// The velocity chart lives in live-velocity-chart.tsx so pages without it don't ship recharts.

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Activity, Gauge, Hash, Target, TrendingUp, Zap } from "lucide-react";
import { MetricCard } from "@/components/metric-card";
import { MetaItem } from "@/components/page-header";
import { PitchControls } from "@/components/pitch-controls";
import { PitcherPicker } from "@/components/pitcher-picker";
import { PitchTable } from "@/components/pitch-table";
import { StrikeZone } from "@/components/strike-zone";
import { useLivePitches } from "@/components/providers/live-pitches-provider";
import { DEFAULT_FILTERS, computeStats, filterPitches, sortPitches } from "@/lib/pitches";
import { groupPitchers, latestGamePitches, pitchNumbers, type PitcherGroup } from "@/lib/pitchers";
import type { PitchStats } from "@/lib/types";

export function LivePitchTable() {
  const { pitches } = useLivePitches();
  const numbers = useMemo(() => pitchNumbers(pitches), [pitches]);
  return <PitchTable pitches={pitches} pitchNumbers={numbers} />;
}

const mph = (v: number) => v.toFixed(1);

const META: Record<string, { label: string; value: (s: PitchStats) => string }> = {
  top: { label: "Top", value: (s) => `${mph(s.maxVelocity)} mph` },
  avg: { label: "Avg", value: (s) => `${mph(s.avgVelocity)} mph` },
  inZone: { label: "In Zone", value: (s) => `${s.inZone}/${s.count}` },
  zonePct: { label: "Zone %", value: (s) => `${s.zonePercentage.toFixed(1)}%` },
};

export function LiveMeta({ items }: { items: (keyof typeof META)[] }) {
  const { stats } = useLivePitches();
  return (
    <>
      {items.map((key) => (
        <MetaItem key={key} label={META[key].label} value={META[key].value(stats)} />
      ))}
    </>
  );
}

export function usePitcherGroups(): PitcherGroup[] {
  const { pitches } = useLivePitches();
  return useMemo(() => groupPitchers(pitches), [pitches]);
}

/** Header stats for the pitcher pages: the selected pitcher, otherwise the latest game. */
export function PitcherMeta({ items, selected }: { items: (keyof typeof META)[]; selected?: string }) {
  const { pitches } = useLivePitches();
  const group = usePitcherGroups().find((g) => g.key === selected);
  const stats = group?.stats ?? computeStats(latestGamePitches(pitches));
  return (
    <>
      {items.map((key) => (
        <MetaItem key={key} label={META[key].label} value={META[key].value(stats)} />
      ))}
    </>
  );
}

type PitcherViewProps = {
  basePath: string;
  /** Pitcher key from the URL; an unknown key behaves like no selection. */
  selected?: string;
};

/** The latest game's pitcher cards, followed by the selected pitcher's content. */
export function PitcherView({
  basePath,
  selected,
  children,
}: PitcherViewProps & { children: (group: PitcherGroup) => ReactNode }) {
  const groups = usePitcherGroups();
  const group = groups.find((g) => g.key === selected);

  if (groups.length === 0) {
    return (
      <div className="rounded-lg border border-dashed p-8 text-center text-muted-foreground">
        Waiting for stream data...
      </div>
    );
  }

  return (
    <>
      <PitcherPicker groups={groups} basePath={basePath} selected={group?.key} />
      {group ? children(group) : <p className="text-sm text-muted-foreground">Select a pitcher to see their data.</p>}
    </>
  );
}

/** Strike zone and pitch log for one pitcher, sharing filters and a selected pitch. */
function PitcherZone({ group }: { group: PitcherGroup }) {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [filters, setFilters] = useState(DEFAULT_FILTERS);
  // Numbered from all the pitcher's pitches, not just the ones shown.
  const numbers = useMemo(() => pitchNumbers(group.pitches), [group.pitches]);
  // The zone takes `shown`, not `sorted`, so re-sorting the log doesn't restack its dots.
  const shown = useMemo(() => filterPitches(group.pitches, filters), [group.pitches, filters]);
  const sorted = useMemo(() => sortPitches(shown, filters.sort), [shown, filters.sort]);
  const order = useMemo(() => sorted.map((p) => p.unique_id), [sorted]);
  // Forget a pitch that has been filtered out or dropped out of the window.
  if (selectedId !== null && !shown.some((p) => p.unique_id === selectedId)) setSelectedId(null);

  const plotRef = useRef<HTMLDivElement>(null);
  const revealPlot = useRef(false);
  const selectFromLog = useCallback((id: string | null) => {
    revealPlot.current = id !== null;
    setSelectedId(id);
  }, []);
  // After a pick from the log, scroll the page only if the plot's answer is off screen (stacked layout).
  useEffect(() => {
    if (!revealPlot.current) return;
    revealPlot.current = false;
    const targets = Array.from(plotRef.current?.querySelectorAll("[data-selection]") ?? []);
    const offScreen = targets.some((el) => {
      const { top, bottom } = el.getBoundingClientRect();
      // 56px is the sticky page header.
      return top < 56 || bottom > window.innerHeight;
    });
    if (!offScreen) return;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const behavior = reduced ? "instant" : "smooth";
    // Show the whole plot with as little movement as possible. A viewport too short for it gets the dot (or the
    // note), centred to leave room for the pop-up.
    const plot = plotRef.current?.querySelector("figure");
    if (plot && plot.offsetHeight <= window.innerHeight - 56) plot.scrollIntoView({ block: "nearest", behavior });
    else targets[0].scrollIntoView({ block: "center", behavior });
  }, [selectedId]);

  return (
    <>
      <PitchControls filters={filters} onChange={setFilters} shown={shown.length} total={group.pitches.length} />
      <section className="grid gap-6 lg:grid-cols-5">
        <div ref={plotRef} className="rounded-xl border border-border bg-card p-6 shadow-card lg:col-span-2">
          <StrikeZone
            pitches={shown}
            pitchNumbers={numbers}
            order={order}
            selectedId={selectedId}
            onSelect={setSelectedId}
          />
        </div>
        <div className="min-w-0 rounded-xl border border-border bg-card p-5 shadow-card lg:col-span-3">
          <h2 className="font-display mb-4 text-xl font-semibold">{group.name}</h2>
          {sorted.length === 0 ? (
            <div className="rounded-lg border border-dashed p-8 text-center text-muted-foreground">
              <p>No pitches match these filters.</p>
              <button
                type="button"
                onClick={() => setFilters({ ...DEFAULT_FILTERS, sort: filters.sort })}
                className="mt-2 cursor-pointer rounded-md px-2 py-1 text-sm text-accent hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                Reset filters
              </button>
            </div>
          ) : (
            // Keyed so changing a control starts the log from the top again.
            <PitchTable
              key={Object.values(filters).join()}
              pitches={sorted}
              pitchNumbers={numbers}
              showPitcher={false}
              selectedId={selectedId}
              onSelect={selectFromLog}
            />
          )}
        </div>
      </section>
    </>
  );
}

export function StrikeZoneView(props: PitcherViewProps) {
  // Keyed so switching pitcher clears the selection and filters.
  return <PitcherView {...props}>{(group) => <PitcherZone key={group.key} group={group} />}</PitcherView>;
}

export function OverviewMetrics() {
  const { stats } = useLivePitches();
  return (
    <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
      <MetricCard label="Pitches Tracked" value={String(stats.count)} helper="rolling window" icon={Activity} />
      <MetricCard label="Top Velocity" value={mph(stats.maxVelocity)} unit="mph" helper="window max" icon={Zap} />
      <MetricCard
        label="Zone Accuracy"
        value={stats.zonePercentage.toFixed(1)}
        unit="%"
        helper={`${stats.inZone} in-zone`}
        icon={Target}
      />
      <MetricCard label="Avg Velo" value={mph(stats.avgVelocity)} unit="mph" helper="all pitches" icon={Gauge} />
    </section>
  );
}

export function VelocityMetrics({
  stats,
  peakShown,
  onTogglePeak,
}: {
  stats: PitchStats;
  peakShown: boolean;
  onTogglePeak: () => void;
}) {
  // Zero means no pitch has a measured speed, so there is nothing to highlight.
  const hasPeak = stats.maxVelocity > 0;
  return (
    <section className="grid gap-4 sm:grid-cols-3">
      <MetricCard
        label="Peak Velocity"
        value={mph(stats.maxVelocity)}
        unit="mph"
        icon={Zap}
        helper={hasPeak ? (peakShown ? "Shown on chart" : "Show on chart") : undefined}
        toggle={
          hasPeak
            ? {
                pressed: peakShown,
                onToggle: onTogglePeak,
                name: `Peak Velocity ${mph(stats.maxVelocity)} mph, show on chart`,
              }
            : undefined
        }
      />
      <MetricCard label="Mean Velocity" value={mph(stats.avgVelocity)} unit="mph" icon={TrendingUp} />
      <MetricCard label="Pitches" value={String(stats.count)} helper="this game" icon={Hash} />
    </section>
  );
}

export function PitchTypeBreakdown({ stats }: { stats: PitchStats }) {
  return (
    <section className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
      {stats.byType.map((t) => (
        <div key={t.pitchType} className="rounded-xl border border-border bg-card p-5 shadow-card">
          <div className="flex items-center justify-between">
            <span className="inline-flex items-center rounded-md border border-border bg-secondary/50 px-2 py-0.5 text-xs font-semibold">
              {t.pitchType}
            </span>
            <span className="text-[11px] uppercase tracking-wider text-muted-foreground">{t.count} pitches</span>
          </div>
          <div className="mt-4 flex items-baseline gap-2">
            <span className="font-mono text-3xl font-semibold tabular-nums">{mph(t.avgVelocity)}</span>
            <span className="text-sm text-muted-foreground">avg mph</span>
          </div>
        </div>
      ))}
    </section>
  );
}
