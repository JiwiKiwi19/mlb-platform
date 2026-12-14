import type { LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";

type MetricCardProps = {
  label: string;
  value: string;
  unit?: string;
  helper?: string;
  icon?: LucideIcon;
  /** Makes the whole card a toggle button, with `helper` as its visible hint. */
  toggle?: { pressed: boolean; onToggle: () => void; name: string };
};

export function MetricCard({ label, value, unit, helper, icon: Icon, toggle }: MetricCardProps) {
  return (
    <div
      className={cn(
        "group relative overflow-hidden rounded-xl border border-border bg-card p-5 shadow-card transition-colors hover:border-primary/40",
        toggle && "hover:border-accent/60 hover:bg-secondary/40",
        toggle?.pressed && "border-accent bg-accent/10 hover:border-accent hover:bg-accent/15",
      )}
    >
      <div className="flex items-start justify-between">
        <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">{label}</p>
        {Icon && (
          <div className="rounded-md bg-secondary/60 p-1.5 text-accent">
            <Icon className="h-3.5 w-3.5" />
          </div>
        )}
      </div>
      <div className="mt-4 flex items-baseline gap-1.5">
        <span className="font-mono text-3xl font-semibold tracking-tight">{value}</span>
        {unit && <span className="text-sm font-medium text-muted-foreground">{unit}</span>}
      </div>
      {helper && (
        <p className={cn("mt-2 text-xs text-muted-foreground", toggle && "text-accent group-hover:underline")}>
          {helper}
        </p>
      )}
      {toggle && (
        // Laid over the card, so the card keeps its markup and the button gets a short name.
        <button
          type="button"
          aria-pressed={toggle.pressed}
          aria-label={toggle.name}
          onClick={toggle.onToggle}
          className="absolute inset-0 cursor-pointer rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
        />
      )}
    </div>
  );
}
