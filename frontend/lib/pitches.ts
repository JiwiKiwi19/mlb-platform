import { mergeRows, parseRows } from "@/lib/rows";
import type { Pitch, PitchStats, PitchTypeStats, ZoneEval } from "@/lib/types";

/**
 * Rolling window shown across the dashboard (server fetch and realtime buffer).
 * Large enough to hold every pitcher of a full game.
 */
export const PITCH_WINDOW = 500;

/** Columns selected from live_pitches; keep in sync with the Pitch type. */
export const PITCH_COLUMNS =
  "id, unique_id, game_id, pitch_type, speed_mph, zone_x, zone_z, zone_eval, pitcher_id, pitcher_full_name, pitcher_team, inning, timestamp, created_at";

const ZONE_EVALS: readonly ZoneEval[] = ["IN ZONE", "OUT OF ZONE", "Unknown"];

const numberOrNull = (v: unknown): number | null => {
  const n = typeof v === "string" ? Number(v) : v;
  return typeof n === "number" && Number.isFinite(n) ? n : null;
};
const stringOrNull = (v: unknown): string | null => (typeof v === "string" ? v : null);

/**
 * Narrow an untrusted row (SSR query result or realtime payload) to a Pitch.
 * Returns null for rows missing their identity fields.
 */
export function parsePitch(row: unknown): Pitch | null {
  if (!row || typeof row !== "object") return null;
  const r = row as Record<string, unknown>;
  const id = numberOrNull(r.id);
  const uniqueId = stringOrNull(r.unique_id);
  const createdAt = stringOrNull(r.created_at);
  if (id === null || !uniqueId || !createdAt) return null;

  const zoneEval = ZONE_EVALS.includes(r.zone_eval as ZoneEval) ? (r.zone_eval as ZoneEval) : "Unknown";

  return {
    id,
    unique_id: uniqueId,
    game_id: numberOrNull(r.game_id),
    pitch_type: stringOrNull(r.pitch_type) ?? "Unknown",
    speed_mph: numberOrNull(r.speed_mph),
    zone_x: numberOrNull(r.zone_x),
    zone_z: numberOrNull(r.zone_z),
    zone_eval: zoneEval,
    pitcher_id: stringOrNull(r.pitcher_id),
    pitcher_full_name: stringOrNull(r.pitcher_full_name) ?? "Unknown",
    pitcher_team: stringOrNull(r.pitcher_team),
    inning: numberOrNull(r.inning),
    timestamp: stringOrNull(r.timestamp),
    created_at: createdAt,
  };
}

export function parsePitches(rows: readonly unknown[] | null | undefined): Pitch[] {
  return parseRows(rows, parsePitch);
}

/** Newest-first merge into the pitch window; a re-delivered row only counts as changed if its speed differs. */
export function mergePitches(current: Pitch[], incoming: readonly Pitch[], limit = PITCH_WINDOW): Pitch[] {
  return mergeRows(current, incoming, limit, (a, b) => a.id === b.id && a.speed_mph === b.speed_mph);
}

export const isInZone = (p: Pick<Pitch, "zone_eval">) => p.zone_eval === "IN ZONE";

const FASTBALL_TYPES: ReadonlySet<string> = new Set([
  "Four-Seam Fastball",
  "Fastball",
  "Sinker",
  "Two-Seam Fastball",
  "Cutter",
]);

/** Every known type that isn't a fastball counts as offspeed; "Unknown" is in neither group. */
export function pitchGroup(type: string): "fastball" | "offspeed" | null {
  if (type === "Unknown") return null;
  return FASTBALL_TYPES.has(type) ? "fastball" : "offspeed";
}

export type PitchFilters = {
  group: "all" | "fastball" | "offspeed";
  /** By plate location, not the umpire's call. */
  zone: "all" | "in" | "out";
  sort: "newest" | "velocity-desc" | "velocity-asc";
};

export const DEFAULT_FILTERS: PitchFilters = { group: "all", zone: "all", sort: "newest" };

const ZONE_FILTERS = { in: "IN ZONE", out: "OUT OF ZONE" } as const;

/** Keeps the input's order. */
export function filterPitches(pitches: readonly Pitch[], { group, zone }: PitchFilters): Pitch[] {
  return pitches.filter(
    (p) =>
      (group === "all" || pitchGroup(p.pitch_type) === group) && (zone === "all" || p.zone_eval === ZONE_FILTERS[zone]),
  );
}

/** Input is newest-first, so the stable sort leaves ties newest first. Unmeasured speeds go last. */
export function sortPitches(pitches: readonly Pitch[], sort: PitchFilters["sort"]): Pitch[] {
  if (sort === "newest") return [...pitches];
  const direction = sort === "velocity-asc" ? 1 : -1;
  return [...pitches].sort((a, b) => {
    if (a.speed_mph === null || b.speed_mph === null)
      return Number(a.speed_mph === null) - Number(b.speed_mph === null);
    return (a.speed_mph - b.speed_mph) * direction;
  });
}

export function computeStats(pitches: readonly Pitch[]): PitchStats {
  let max = 0;
  let sum = 0;
  let measured = 0;
  let inZone = 0;
  const types = new Map<string, { sum: number; measured: number; count: number }>();

  for (const p of pitches) {
    if (isInZone(p)) inZone += 1;
    const t = types.get(p.pitch_type) ?? { sum: 0, measured: 0, count: 0 };
    t.count += 1;
    if (p.speed_mph !== null) {
      max = Math.max(max, p.speed_mph);
      sum += p.speed_mph;
      measured += 1;
      t.sum += p.speed_mph;
      t.measured += 1;
    }
    types.set(p.pitch_type, t);
  }

  const byType: PitchTypeStats[] = Array.from(types, ([pitchType, t]) => ({
    pitchType,
    count: t.count,
    avgVelocity: t.measured ? t.sum / t.measured : 0,
  })).sort((a, b) => b.count - a.count || a.pitchType.localeCompare(b.pitchType));

  return {
    count: pitches.length,
    maxVelocity: max,
    avgVelocity: measured ? sum / measured : 0,
    inZone,
    zonePercentage: pitches.length ? (inZone / pitches.length) * 100 : 0,
    byType,
  };
}

// A fixed locale and time zone make server and client render identical text,
// which avoids hydration mismatches. MLB publishes game times in ET.
const timeFormatter = new Intl.DateTimeFormat("en-US", {
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  hour12: false,
  timeZone: "America/New_York",
});

/** Formats any row timestamp (pitches, alerts) identically on server and client. */
export function formatPitchTime(iso: string | null): string {
  if (!iso) return "--:--:--";
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? "--:--:--" : timeFormatter.format(date);
}
