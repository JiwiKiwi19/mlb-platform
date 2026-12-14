"use client";

import { useEffect, useId, useRef, useState, type KeyboardEvent, type MouseEvent } from "react";
import { X } from "lucide-react";
import { isInZone } from "@/lib/pitches";
import type { Pitch } from "@/lib/types";

type PitchDot = Pick<Pitch, "unique_id" | "zone_x" | "zone_z" | "zone_eval" | "pitch_type" | "speed_mph">;

export interface StrikeZoneProps {
  /** Newest first. */
  pitches: readonly PitchDot[];
  /** unique_id → the pitcher's pitch number. */
  pitchNumbers: ReadonlyMap<string, number>;
  /** unique_ids in the order the arrow keys follow; defaults to the order of `pitches`. */
  order?: readonly string[];
  /** unique_id of the selected pitch. */
  selectedId?: string | null;
  /** Makes the dots selectable; without it the zone is a static image. */
  onSelect?: (id: string | null) => void;
}

const W = 300;
const H = 320;
// Radius of the invisible tap target around each dot, in viewBox units.
const HIT_R = 14;

// Rule-book zone in feet (catcher's view); mirrors backend mlb_pipeline/zone.py.
const STRIKE_X_MIN = -0.83;
const STRIKE_X_MAX = 0.83;
const STRIKE_Z_MIN = 1.5;
const STRIKE_Z_MAX = 3.5;

const DISPLAY_X_MIN = STRIKE_X_MIN - 0.9;
const DISPLAY_X_MAX = STRIKE_X_MAX + 0.9;
const DISPLAY_Z_MIN = STRIKE_Z_MIN - 1.0;
const DISPLAY_Z_MAX = STRIKE_Z_MAX + 1.0;

const mapX = (x: number) => ((x - DISPLAY_X_MIN) / (DISPLAY_X_MAX - DISPLAY_X_MIN)) * W;
const mapZ = (z: number) => H - ((z - DISPLAY_Z_MIN) / (DISPLAY_Z_MAX - DISPLAY_Z_MIN)) * H;

const STRIKE_COLOR = "#fb7185";
const BALL_COLOR = "#60a5fa";

const SZ_LEFT = mapX(STRIKE_X_MIN);
const SZ_RIGHT = mapX(STRIKE_X_MAX);
const SZ_TOP = mapZ(STRIKE_Z_MAX);
const SZ_BOTTOM = mapZ(STRIKE_Z_MIN);

const hasLocation = (p: PitchDot): p is PitchDot & { zone_x: number; zone_z: number } =>
  p.zone_x !== null && p.zone_z !== null;

const speedText = (p: PitchDot) => `${p.speed_mph !== null ? p.speed_mph.toFixed(1) : "--"} mph`;
const zoneColor = (p: PitchDot) => (isInZone(p) ? STRIKE_COLOR : BALL_COLOR);
// Wild pitches fall outside the drawing and would be clipped, leaving an invisible button.
const isVisible = (p: { zone_x: number; zone_z: number }) =>
  Math.abs(mapX(p.zone_x) - W / 2) <= W / 2 && Math.abs(mapZ(p.zone_z) - H / 2) <= H / 2;
const percent = (value: number, size: number) => (value / size) * 100;

export function StrikeZone({ pitches, pitchNumbers, order, selectedId, onSelect }: StrikeZoneProps) {
  const svgRef = useRef<SVGSVGElement>(null);
  const hintId = useId();
  const [focusId, setFocusId] = useState<string | null>(null);

  // Oldest first: newer dots sit on top, and arriving pitches don't reorder the existing nodes.
  const dots = pitches.filter(hasLocation).filter(isVisible).reverse();
  const selected = onSelect ? dots.find((p) => p.unique_id === selectedId) : undefined;
  // A pitch picked from the log may have no dot to ring.
  const unplotted = onSelect && !selected ? pitches.find((p) => p.unique_id === selectedId) : undefined;
  const drawn = new Set(dots.map((p) => p.unique_id));
  const navIds = (order ?? pitches.map((p) => p.unique_id)).filter((id) => drawn.has(id));
  const numberText = (id: string) => `Pitch #${pitchNumbers.get(id) ?? "--"}`;
  // Roving tabindex: the whole zone is a single tab stop.
  const tabId = dots.find((p) => p.unique_id === focusId)?.unique_id ?? selected?.unique_id ?? navIds[0];

  const focusDot = (id: string) =>
    Array.from(svgRef.current?.querySelectorAll<SVGGElement>("[data-pitch-id]") ?? [])
      .find((el) => el.dataset.pitchId === id)
      ?.focus();

  const close = () => {
    if (selected) focusDot(selected.unique_id);
    onSelect?.(null);
  };

  const isOpen = selected !== undefined || unplotted !== undefined;
  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: globalThis.KeyboardEvent) => {
      if (e.key === "Escape") onSelect?.(null);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isOpen, onSelect]);

  const toggle = (id: string) => onSelect?.(id === selected?.unique_id ? null : id);

  // Tap targets overlap in a crowded zone, so a pointer click goes to the nearest dot, not the topmost target.
  const nearestId = (e: MouseEvent, fallback: string) => {
    const box = svgRef.current?.getBoundingClientRect();
    // Keyboard and assistive-tech clicks carry no pointer position.
    if (!box?.width || e.detail === 0) return fallback;
    const x = ((e.clientX - box.left) / box.width) * W;
    const y = ((e.clientY - box.top) / box.height) * H;
    const distance = (p: (typeof dots)[number]) => Math.hypot(mapX(p.zone_x) - x, mapZ(p.zone_z) - y);
    // The selected dot is drawn on top, so it wins ties.
    const candidates = selected ? [...dots, selected] : dots;
    return candidates.reduce((best, p) => (distance(p) <= distance(best) ? p : best)).unique_id;
  };

  const onDotKeyDown = (e: KeyboardEvent, id: string) => {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      toggle(id);
      return;
    }
    // Down/right moves to the next row of the pitch log.
    const index = navIds.indexOf(id);
    const target = {
      ArrowDown: index + 1,
      ArrowRight: index + 1,
      ArrowUp: index - 1,
      ArrowLeft: index - 1,
      Home: 0,
      End: navIds.length - 1,
    }[e.key];
    if (target === undefined) return;
    e.preventDefault();
    if (navIds[target]) focusDot(navIds[target]);
  };

  return (
    // scroll-mt clears the sticky page header.
    <figure className="mx-auto w-full max-w-85 scroll-mt-16 rounded-xl border border-border bg-card p-3.5 text-center shadow-card">
      <div className="relative">
        <svg
          ref={svgRef}
          viewBox={`0 0 ${W} ${H}`}
          className="block w-full rounded-lg border border-border bg-secondary"
          style={{ aspectRatio: `${W} / ${H}` }}
          role={onSelect ? "group" : "img"}
          aria-label={`Strike zone with ${pitches.length} pitch locations`}
          aria-describedby={onSelect ? hintId : undefined}
          onClick={() => onSelect?.(null)}
        >
          <path
            d={`M ${W / 2 - 24} ${H - 12} L ${W / 2 + 24} ${H - 12} L ${W / 2 + 24} ${H - 6} L ${W / 2} ${H} L ${W / 2 - 24} ${H - 6} Z`}
            fill="#cbd5e1"
            opacity="0.8"
          />
          <rect
            x={SZ_LEFT}
            y={SZ_TOP}
            width={SZ_RIGHT - SZ_LEFT}
            height={SZ_BOTTOM - SZ_TOP}
            fill="rgba(0,102,204,0.04)"
            stroke="rgba(0, 63, 125, 0.45)"
            strokeWidth="2"
            strokeDasharray="6 4"
          />

          {dots.map((p) => (
            <g
              key={p.unique_id}
              data-pitch-id={p.unique_id}
              className="group outline-none"
              {...(onSelect && {
                role: "button",
                tabIndex: p.unique_id === tabId ? 0 : -1,
                "aria-pressed": p === selected,
                "aria-label": `${p.pitch_type}, ${speedText(p)}, ${numberText(p.unique_id)}, ${p.zone_eval}`,
                onFocus: () => setFocusId(p.unique_id),
                onKeyDown: (e: KeyboardEvent) => onDotKeyDown(e, p.unique_id),
                onClick: (e: MouseEvent) => {
                  e.stopPropagation();
                  toggle(nearestId(e, p.unique_id));
                },
              })}
            >
              <circle
                data-testid="pitch-dot"
                cx={mapX(p.zone_x)}
                cy={mapZ(p.zone_z)}
                r="6"
                fill={zoneColor(p)}
                opacity="0.35"
              />
              {onSelect && (
                <circle
                  cx={mapX(p.zone_x)}
                  cy={mapZ(p.zone_z)}
                  r={HIT_R}
                  fill="transparent"
                  strokeWidth="2"
                  className="cursor-pointer group-focus-visible:stroke-ring"
                />
              )}
            </g>
          ))}

          {selected && (
            <g data-testid="selected-pitch-marker" data-selection className="pointer-events-none">
              <circle
                cx={mapX(selected.zone_x)}
                cy={mapZ(selected.zone_z)}
                r="8"
                fill={zoneColor(selected)}
                stroke="#fff"
                strokeWidth="2.5"
              />
              <circle
                cx={mapX(selected.zone_x)}
                cy={mapZ(selected.zone_z)}
                r="12"
                fill="none"
                stroke="#fff"
                strokeWidth="2"
              />
            </g>
          )}
        </svg>

        {selected && (
          <div
            role="dialog"
            data-selection
            aria-label="Pitch details"
            className="absolute w-max max-w-full rounded-lg border border-border bg-popover py-2 pr-1 pl-3 text-left text-xs text-popover-foreground shadow-lg"
            // Shifting by the same percentage as `left` keeps it inside the zone at either edge;
            // it opens below dots in the top half and above the rest.
            style={{
              left: `${percent(mapX(selected.zone_x), W)}%`,
              top: `${percent(mapZ(selected.zone_z), H)}%`,
              transform: `translate(-${percent(mapX(selected.zone_x), W)}%, ${
                mapZ(selected.zone_z) < H / 2 ? "18px" : "calc(-100% - 18px)"
              })`,
            }}
          >
            <div className="flex items-start gap-2">
              <div>
                <p className="font-mono text-base font-semibold tabular-nums">{speedText(selected)}</p>
                <p className="font-medium">{selected.pitch_type}</p>
                <p className="text-muted-foreground">
                  {numberText(selected.unique_id)} · {selected.zone_eval}
                </p>
              </div>
              <button
                type="button"
                aria-label="Close pitch details"
                onClick={close}
                className="-mt-1 cursor-pointer rounded-md p-1 text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <X className="size-4" />
              </button>
            </div>
          </div>
        )}
      </div>
      {onSelect && (
        // Always mounted, so screen readers announce the text when it appears.
        <p aria-live="polite" className="text-xs text-muted-foreground">
          {unplotted && (
            <span data-selection className="mt-2 block">
              {numberText(unplotted.unique_id)}{" "}
              {hasLocation(unplotted)
                ? "is outside the plotted area."
                : "has no recorded location, so it isn't plotted."}
            </span>
          )}
        </p>
      )}
      {onSelect && (
        <p id={hintId} className="sr-only">
          Use the arrow keys to move between pitches, and Enter or Space to show a pitch.
        </p>
      )}
      <figcaption className="mt-2 text-[0.72rem] font-bold uppercase tracking-[0.12em] text-muted-foreground">
        Catcher&apos;s View
      </figcaption>
    </figure>
  );
}
