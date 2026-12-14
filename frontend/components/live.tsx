"use client";

// Realtime-connected widgets. Each reads from LivePitchesProvider and renders a
// presentational component, so pages stay server components.
// The velocity chart lives in live-velocity-chart.tsx so pages without it don't ship recharts.

import { useMemo, useState, type ReactNode } from "react";
import { Activity, Gauge, Hash, Target, TrendingUp, Zap } from "lucide-react";
import { MetricCard } from "@/components/metric-card";
import { MetaItem } from "@/components/page-header";
import { PitcherPicker } from "@/components/pitcher-picker";
import { PitchTable } from "@/components/pitch-table";
import { StrikeZone } from "@/components/strike-zone";
import { useLivePitches } from "@/components/providers/live-pitches-provider";
import { computeStats } from "@/lib/pitches";
import { groupPitchers, latestGamePitches, type PitcherGroup } from "@/lib/pitchers";
import type { PitchStats } from "@/lib/types";

export function LivePitchTable() {
  return <PitchTable pitches={useLivePitches().pitches} />;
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

/** Strike zone and pitch log for one pitcher, sharing a selected pitch. */
function PitcherZone({ group }: { group: PitcherGroup }) {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  // Forget a pitch that has dropped out of the window.
  if (selectedId !== null && !group.pitches.some((p) => p.unique_id === selectedId)) setSelectedId(null);

  return (
    <section className="grid gap-6 lg:grid-cols-5">
      <div className="rounded-xl border border-border bg-card p-6 shadow-card lg:col-span-2">
        <StrikeZone pitches={group.pitches} selectedId={selectedId} onSelect={setSelectedId} />
      </div>
      <div className="min-w-0 rounded-xl border border-border bg-card p-5 shadow-card lg:col-span-3">
        <h2 className="font-display mb-4 text-xl font-semibold">{group.name}</h2>
        <PitchTable pitches={group.pitches} showPitcher={false} selectedId={selectedId} />
      </div>
    </section>
  );
}

export function StrikeZoneView(props: PitcherViewProps) {
  // Keyed so switching pitcher clears the selection.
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

export function VelocityMetrics({ stats }: { stats: PitchStats }) {
  return (
    <section className="grid gap-4 sm:grid-cols-3">
      <MetricCard label="Peak Velocity" value={mph(stats.maxVelocity)} unit="mph" icon={Zap} />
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
