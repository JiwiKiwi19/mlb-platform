import { REPLAY_PREFIX } from "@/lib/alerts";
import { computeStats } from "@/lib/pitches";
import type { Pitch, PitchStats } from "@/lib/types";

export type PitcherGroup = {
  /** pitcher_id, falling back to the pitcher's name. Used in `?pitcher=`. */
  key: string;
  name: string;
  /** Newest first, like the pitch buffer. */
  pitches: Pitch[];
  stats: PitchStats;
};

// "" for real pitches, "replay:<run id>:" for a replay run, so a replay never
// mixes with the original game (or an earlier run of it).
const feedOf = (p: Pitch) =>
  p.unique_id.startsWith(REPLAY_PREFIX) ? p.unique_id.slice(0, p.unique_id.indexOf(":", REPLAY_PREFIX.length) + 1) : "";

/** Pitches of the game the newest pitch belongs to, newest first. */
export function latestGamePitches(pitches: readonly Pitch[]): Pitch[] {
  if (pitches.length === 0) return [];
  const [newest] = pitches;
  return pitches.filter((p) => p.game_id === newest.game_id && feedOf(p) === feedOf(newest));
}

export const pitcherKey = (p: Pick<Pitch, "pitcher_id" | "pitcher_full_name">) => p.pitcher_id ?? p.pitcher_full_name;

/**
 * unique_id → the pitcher's pitch number in that game (and replay run), starting at 1.
 * Input is newest-first and unfiltered, so filtering or sorting never renumbers.
 */
export function pitchNumbers(pitches: readonly Pitch[]): Map<string, number> {
  const counts = new Map<string, number>();
  const numbers = new Map<string, number>();
  for (let i = pitches.length - 1; i >= 0; i--) {
    const p = pitches[i];
    const outing = JSON.stringify([p.game_id, feedOf(p), pitcherKey(p)]);
    const n = (counts.get(outing) ?? 0) + 1;
    counts.set(outing, n);
    numbers.set(p.unique_id, n);
  }
  return numbers;
}

/** The latest game's pitchers in order of appearance. */
export function groupPitchers(pitches: readonly Pitch[]): PitcherGroup[] {
  const byKey = new Map<string, Pitch[]>();
  // Walk oldest → newest so the map is ordered by first appearance.
  for (const p of latestGamePitches(pitches).reverse()) {
    const key = pitcherKey(p);
    const group = byKey.get(key);
    if (group) group.push(p);
    else byKey.set(key, [p]);
  }
  return Array.from(byKey, ([key, group]) => {
    group.reverse();
    return { key, name: group[0].pitcher_full_name, pitches: group, stats: computeStats(group) };
  });
}
