import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { alertHeadline, isReplay, parseAlertId } from "@/lib/alerts";
import { formatPitchTime } from "@/lib/pitches";
import { fetchAlertById } from "@/lib/supabase/server";
import { PageHeader } from "@/components/page-header";
import { ReplayBadge } from "@/components/replay-badge";

type Props = { params: { id: string } };

const mph = (v: number | null) => (v === null ? "--" : v.toFixed(1));
const signedMph = (v: number | null) => (v !== null && v > 0 ? `+${mph(v)}` : mph(v));

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const id = parseAlertId(params.id);
  const alert = id === null ? null : await fetchAlertById(id);
  if (!alert) return { title: "Live MLB Alert" };

  const title = alertHeadline(alert);
  const description = alert.message;
  return {
    title,
    description,
    openGraph: { title, description, type: "article", siteName: "VeloWatch" },
    twitter: { card: "summary_large_image", title, description },
  };
}

export default async function AlertSharePage({ params }: Props) {
  const id = parseAlertId(params.id);
  if (id === null) notFound();
  const alert = await fetchAlertById(id);
  if (!alert) notFound();

  const rows: [string, string][] = [
    ["Pitcher", alert.pitcher_name ?? `Pitcher ${alert.pitcher_id}`],
    ["Team", alert.team ?? "--"],
    ["Pitch", alert.pitch_type ?? "--"],
    ["Baseline", `${mph(alert.baseline_mph)} mph`],
    ["Recent", `${mph(alert.recent_mph)} mph`],
    ["Change", `${signedMph(alert.delta_mph)} mph`],
    ["Severity", alert.severity],
    ["Detected", `${formatPitchTime(alert.created_at)} ET`],
  ];

  return (
    <div className="mx-auto flex max-w-350 flex-col gap-6">
      <PageHeader eyebrow="Intelligence Engine" title={alert.alert_type} description={alert.message} />
      <section className="rounded-xl border border-border bg-card p-5 shadow-card">
        <div className="flex items-center gap-2">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-accent">Alert</p>
          {isReplay(alert) && <ReplayBadge />}
        </div>
        <h2 className="font-display mb-4 mt-1 text-xl font-semibold">{alertHeadline(alert)}</h2>
        <dl className="grid grid-cols-2 gap-4 sm:grid-cols-4">
          {rows.map(([label, value]) => (
            <div key={label}>
              <dt className="text-xs text-muted-foreground">{label}</dt>
              <dd className="font-mono text-sm capitalize tabular-nums">{value}</dd>
            </div>
          ))}
        </dl>
      </section>
      <Link href="/alerts" className="text-sm font-medium text-accent hover:underline">
        Back to all alerts
      </Link>
    </div>
  );
}
