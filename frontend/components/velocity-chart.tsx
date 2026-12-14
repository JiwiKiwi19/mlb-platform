"use client";

import { useMemo } from "react";
import {
  CartesianGrid,
  DefaultZIndexes,
  Line,
  LineChart,
  ResponsiveContainer,
  Symbols,
  Tooltip,
  useChartWidth,
  useXAxisScale,
  useYAxisScale,
  XAxis,
  YAxis,
  ZIndexLayer,
} from "recharts";
import { buildVelocitySeries, peakLabel, peakPoints, pitchStyle, type VelocityPoint } from "@/lib/velocity";
import type { Pitch } from "@/lib/types";

const AXIS = "oklch(0.68 0.02 255)";

const DIMMED = 0.3;

/** A pitch type's point marker, shared by the chart and its legend. */
function Marker({
  type,
  cx,
  cy,
  size = 56,
  opacity,
}: {
  type: string;
  cx: number;
  cy: number;
  size?: number;
  opacity?: number;
}) {
  const { color, shape } = pitchStyle(type);
  return <Symbols cx={cx} cy={cy} type={shape} size={size} fill={color} fillOpacity={opacity} />;
}

/** Ringed markers on the peak pitches and one callout for them, drawn above the series. */
function PeakMarks({ peaks }: { peaks: readonly VelocityPoint[] }) {
  const xScale = useXAxisScale();
  const yScale = useYAxisScale();
  const width = useChartWidth();
  const marks = peaks.flatMap((p) => {
    const cx = xScale?.(p.n);
    const cy = yScale?.(p.speed);
    return cx === undefined || cy === undefined ? [] : [{ ...p, cx, cy }];
  });
  if (!width || marks.length === 0) return null;

  const lines = peakLabel(peaks);
  // Anchored to the newest peak pitch. SVG text can't be measured before it renders, so the
  // width is a generous estimate, used to keep the callout inside the chart.
  const { cx, cy } = marks[marks.length - 1];
  const half = (Math.max(...lines.map((line) => line.length)) * 6.5) / 2;
  const x = Math.max(half, Math.min(cx, width - half));
  // All peaks share one height, so a callout above or below it never covers another marker.
  const above = cy - 16 - lines.length * 14;
  const top = above >= 0 ? above : cy + 16;

  return (
    <ZIndexLayer zIndex={DefaultZIndexes.label}>
      <g data-testid="peak-marks" pointerEvents="none">
        {marks.map((m) => (
          <g key={m.n}>
            <circle cx={m.cx} cy={m.cy} r={12} fill="var(--card)" stroke="var(--foreground)" strokeWidth={2} />
            <Marker type={m.type} cx={m.cx} cy={m.cy} size={130} />
          </g>
        ))}
        <text
          textAnchor="middle"
          fontSize={11}
          fill="var(--foreground)"
          stroke="var(--card)"
          strokeWidth={4}
          strokeLinejoin="round"
          paintOrder="stroke"
        >
          {lines.map((line, i) => (
            <tspan key={line} x={x} y={top + 11 + i * 14} fontWeight={i === 0 ? 700 : 400}>
              {line}
            </tspan>
          ))}
        </text>
      </g>
    </ZIndexLayer>
  );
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
export function VelocityChart({
  pitches,
  highlightPeak = false,
}: {
  pitches: readonly Pitch[];
  highlightPeak?: boolean;
}) {
  const { points, types, domain, measured } = useMemo(() => buildVelocitySeries(pitches), [pitches]);
  const peaks = highlightPeak ? peakPoints(points) : [];
  const dim = highlightPeak ? DIMMED : undefined;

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
        aria-label={[
          `Velocity by pitch type, ${measured} pitches: ${types.join(", ")}`,
          ...(peaks.length ? [`Peak highlighted: ${peakLabel(peaks).join(" ")}`] : []),
        ].join(". ")}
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
                strokeOpacity={dim}
                dot={({ key, cx, cy }) =>
                  typeof cx === "number" && typeof cy === "number" ? (
                    <Marker key={key} type={type} cx={cx} cy={cy} opacity={dim} />
                  ) : (
                    <g key={key} />
                  )
                }
                isAnimationActive={false}
              />
            ))}
            {highlightPeak && <PeakMarks peaks={peaks} />}
          </LineChart>
        </ResponsiveContainer>
      </div>
      <p className="mt-1 text-center text-[11px] text-muted-foreground">Pitch number in game</p>
    </div>
  );
}
