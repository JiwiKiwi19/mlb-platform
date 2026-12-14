"use client";

import { useLivePitches } from "@/components/providers/live-pitches-provider";
import { ReplayBadge } from "@/components/replay-badge";
import { REPLAY_PREFIX } from "@/lib/alerts";

/** Header notice while any buffered pitch, and so any table or chart, comes from a replay. */
export function ReplayIndicator() {
  const { pitches } = useLivePitches();
  return pitches.some((p) => p.unique_id.startsWith(REPLAY_PREFIX)) ? <ReplayBadge label="Replay data" /> : null;
}
