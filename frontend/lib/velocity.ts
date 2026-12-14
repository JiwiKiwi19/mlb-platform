import type { Pitch } from "@/lib/types";

export type VelocityPoint = {
  /** The pitcher's pitch number in the game, starting at 1. */
  n: number;
  speed: number | null;
  type: string;
};

export type VelocitySeries = {
  /** Every pitch, oldest → newest. */
  points: VelocityPoint[];
  /** Pitch types with at least one measured speed, in order of first use. One chart series each. */
  types: string[];
  domain: [number, number];
  measured: number;
};

/** Chart data for one pitcher. Input is newest-first. */
export function buildVelocitySeries(pitches: readonly Pitch[]): VelocitySeries {
  const points: VelocityPoint[] = [];
  const types = new Set<string>();
  const speeds: number[] = [];
  for (let i = pitches.length - 1; i >= 0; i--) {
    const { speed_mph: speed, pitch_type: type } = pitches[i];
    points.push({ n: points.length + 1, speed, type });
    if (speed === null) continue;
    speeds.push(speed);
    types.add(type);
  }
  return {
    points,
    types: Array.from(types),
    domain: speeds.length ? [Math.floor(Math.min(...speeds) - 3), Math.ceil(Math.max(...speeds) + 3)] : [70, 105],
    measured: speeds.length,
  };
}

export type PointShape = "circle" | "cross" | "diamond" | "square" | "star" | "triangle" | "wye";
export type PitchStyle = { color: string; shape: PointShape };

// Fixed per pitch type name, so a type looks the same for every pitcher. Colours are the
// dataviz dark-mode categorical set; related breaking/split pitches share a hue and differ by shape.
const STYLES: Record<string, PitchStyle> = {
  "Four-Seam Fastball": { color: "#338ced", shape: "circle" },
  Fastball: { color: "#338ced", shape: "circle" },
  Sinker: { color: "#e76624", shape: "square" },
  Changeup: { color: "#00a888", shape: "triangle" },
  Slider: { color: "#d28e05", shape: "diamond" },
  Curveball: { color: "#e24d8b", shape: "wye" },
  "Knuckle Curve": { color: "#e24d8b", shape: "star" },
  "Slow Curve": { color: "#e24d8b", shape: "cross" },
  Slurve: { color: "#e24d8b", shape: "triangle" },
  Cutter: { color: "#0aac23", shape: "cross" },
  Sweeper: { color: "#9887ef", shape: "star" },
  Splitter: { color: "#eb6263", shape: "wye" },
  Forkball: { color: "#eb6263", shape: "square" },
};

const OTHER: PitchStyle = { color: "#9ca3af", shape: "diamond" };

export const pitchStyle = (type: string): PitchStyle => STYLES[type] ?? OTHER;
