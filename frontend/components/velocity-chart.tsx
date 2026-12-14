"use client";

import { useMemo } from "react";
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Symbols, Tooltip, XAxis, YAxis } from "recharts";
import { buildVelocitySeries, pitchStyle, type VelocityPoint } from "@/lib/velocity";
import type { Pitch } from "@/lib/types";

const AXIS = "oklch(0.68 0.02 255)";

/** A pitch type's point marker, shared by the chart and its legend. */
function Marker({ type, cx, cy }: { type: string; cx: number; cy: number }) {
  const { color, shape } = pitchStyle(type);
  return <Symbols cx={cx} cy={cy} type={shape} size={56} fill={color} />;
}

function ChartTooltip({ active, payload }: { active?: boolean; payload?: { payload: VelocityPoint }[] }) {
  if (!active || !payload?.length) return null;
  const d = payload[0].payload;
  if (d.speed === null) return null;
  return (
    <div className="rounded-md border border-border bg-popover px-3 py-2 text-xs shadow-card">
      <p className="font-mono text-base font-semibold">
        {d.speed.toFixed(1)} <span className="text-xs text-muted-foreground">mph</span>
      </p>
      <p className="text-muted-foreground">
        {d.type} · pitch {d.n}
      </p>
    </div>
  );
}

/** Velocity of one pitcher, one line per pitch type. `pitches` is newest-first and from a single pitcher. */
export function VelocityChart({ pitches }: { pitches: readonly Pitch[] }) {
  const { points, types, domain, measured } = useMemo(() => buildVelocitySeries(pitches), [pitches]);

  if (measured === 0) {
    return (
      <div className="flex h-80 w-full items-center justify-center rounded-lg border border-dashed text-muted-foreground">
        Waiting for velocity data...
      </div>
    );
  }

  return (
    <div>
      <ul aria-label="Pitch types" className="mb-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
        {types.map((type) => (
          <li key={type} className="inline-flex items-center gap-1.5">
            <svg width="12" height="12" aria-hidden="true">
              <Marker type={type} cx={6} cy={6} />
            </svg>
            {type}
          </li>
        ))}
      </ul>
      <div
        className="h-80 w-full"
        role="img"
        aria-label={`Velocity by pitch type, ${measured} pitches: ${types.join(", ")}`}
      >
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={points} margin={{ top: 10, right: 12, left: -10, bottom: 0 }}>
            <CartesianGrid stroke="oklch(1 0 0 / 0.05)" vertical={false} />
            <XAxis
              dataKey="n"
              type="number"
              domain={["dataMin", "dataMax"]}
              allowDecimals={false}
              padding={{ left: 8, right: 8 }}
              stroke={AXIS}
              fontSize={11}
              tickLine={false}
              axisLine={false}
            />
            <YAxis domain={domain} stroke={AXIS} fontSize={11} tickLine={false} axisLine={false} />
            <Tooltip cursor={{ stroke: AXIS, strokeWidth: 1, strokeDasharray: "3 3" }} content={<ChartTooltip />} />
            {/* Animation replays on every streamed point; disable it for live data. */}
            {types.map((type) => (
              <Line
                key={type}
                name={type}
                // Null for other types' pitches; connectNulls joins this type across those gaps.
                dataKey={(point: VelocityPoint) => (point.type === type ? point.speed : null)}
                connectNulls
                stroke={pitchStyle(type).color}
                strokeWidth={2}
                dot={({ key, cx, cy }) =>
                  typeof cx === "number" && typeof cy === "number" ? (
                    <Marker key={key} type={type} cx={cx} cy={cy} />
                  ) : (
                    <g key={key} />
                  )
                }
                isAnimationActive={false}
              />
            ))}
          </LineChart>
        </ResponsiveContainer>
      </div>
      <p className="mt-1 text-center text-[11px] text-muted-foreground">Pitch number in game</p>
    </div>
  );
}
