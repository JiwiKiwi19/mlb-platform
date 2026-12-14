import type { PitchFilters } from "@/lib/pitches";

type Options<K extends keyof PitchFilters> = readonly (readonly [PitchFilters[K], string])[];

const GROUPS: Options<"group"> = [
  ["all", "All"],
  ["fastball", "Fastball"],
  ["offspeed", "Offspeed"],
];
const ZONES: Options<"zone"> = [
  ["all", "All"],
  ["in", "In zone"],
  ["out", "Out of zone"],
];
const SORTS: Options<"sort"> = [
  ["newest", "Newest first"],
  ["velocity-desc", "Velocity high to low"],
  ["velocity-asc", "Velocity low to high"],
];

function Select<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: readonly (readonly [T, string])[];
  onChange: (value: T) => void;
}) {
  return (
    <label className="flex flex-col gap-1">
      <span className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">{label}</span>
      <select
        value={value}
        onChange={(e) => onChange(e.target.value as T)}
        className="cursor-pointer rounded-md border border-border bg-secondary px-2 py-1.5 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        {options.map(([option, text]) => (
          <option key={option} value={option}>
            {text}
          </option>
        ))}
      </select>
    </label>
  );
}

/** Filter and sort controls for a pitcher's strike zone and pitch log. */
export function PitchControls({
  filters,
  onChange,
  shown,
  total,
}: {
  filters: PitchFilters;
  onChange: (filters: PitchFilters) => void;
  shown: number;
  total: number;
}) {
  return (
    <div
      role="group"
      aria-label="Filter and sort pitches"
      className="flex flex-wrap items-end gap-3 rounded-xl border border-border bg-card p-4 shadow-card"
    >
      <Select
        label="Pitch group"
        value={filters.group}
        options={GROUPS}
        onChange={(group) => onChange({ ...filters, group })}
      />
      <Select
        label="Zone (by location)"
        value={filters.zone}
        options={ZONES}
        onChange={(zone) => onChange({ ...filters, zone })}
      />
      <Select
        label="Sort by"
        value={filters.sort}
        options={SORTS}
        onChange={(sort) => onChange({ ...filters, sort })}
      />
      <p role="status" className="ml-auto py-1.5 text-sm tabular-nums text-muted-foreground">
        Showing {shown} of {total} {total === 1 ? "pitch" : "pitches"}
      </p>
    </div>
  );
}
