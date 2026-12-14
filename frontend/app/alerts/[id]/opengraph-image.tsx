import { ImageResponse } from "next/og";
import { LOGO_PNG_DATA_URI } from "@/lib/logo-data";
import { isReplay, parseAlertId } from "@/lib/alerts";
import { fetchAlertById } from "@/lib/supabase/server";

export const runtime = "nodejs";
export const alt = "Live MLB alert";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

const SEVERITY_COLOR = { critical: "#f87171", warning: "#fbbf24", info: "#38bdf8" } as const;

const mph = (v: number | null) => (v === null ? "--" : v.toFixed(1));
const signedMph = (v: number) => `${v > 0 ? "+" : ""}${v.toFixed(1)}`;

export default async function Image({ params }: { params: { id: string } }) {
  const id = parseAlertId(params.id);
  const alert = id === null ? null : await fetchAlertById(id);
  const color = alert ? SEVERITY_COLOR[alert.severity] : SEVERITY_COLOR.info;

  const root = {
    width: "100%",
    height: "100%",
    display: "flex",
    flexDirection: "column",
    justifyContent: "space-between",
    padding: 72,
    background: "#0b1120",
    color: "#f8fafc",
  } as const;

  const replay = alert !== null && isReplay(alert);

  const footer = (
    <div style={{ display: "flex", alignItems: "center", fontSize: 28, color: "#94a3b8" }}>
      {/* eslint-disable-next-line @next/next/no-img-element -- next/og renders plain elements only */}
      <img src={LOGO_PNG_DATA_URI} width={48} height={48} alt="" style={{ marginRight: 16 }} />
      {replay ? "VeloWatch - Replay of a past game" : "VeloWatch - Live MLB Pitch Analytics"}
    </div>
  );

  if (!alert) {
    return new ImageResponse(
      <div style={root}>
        <div style={{ display: "flex", fontSize: 40, color }}>Live MLB Alert</div>
        <div style={{ display: "flex", fontSize: 84, fontWeight: 700 }}>Live MLB Alerts</div>
        {footer}
      </div>,
      size,
    );
  }

  const name = alert.pitcher_name ?? `Pitcher ${alert.pitcher_id}`;
  const sub = [alert.team, alert.pitch_type].filter(Boolean).join(" - ");

  return new ImageResponse(
    <div style={root}>
      <div style={{ display: "flex", alignItems: "center" }}>
        <div
          style={{
            display: "flex",
            padding: "10px 24px",
            borderRadius: 12,
            border: `3px solid ${color}`,
            color,
            fontSize: 32,
            fontWeight: 700,
            textTransform: "uppercase",
          }}
        >
          {alert.alert_type}
        </div>
        {replay && (
          <div
            style={{
              display: "flex",
              marginLeft: 24,
              padding: "10px 24px",
              borderRadius: 12,
              background: "#f8fafc",
              color: "#0b1120",
              fontSize: 32,
              fontWeight: 700,
              textTransform: "uppercase",
            }}
          >
            Replay
          </div>
        )}
      </div>
      <div style={{ display: "flex", flexDirection: "column" }}>
        <div style={{ display: "flex", fontSize: 76, fontWeight: 700 }}>{name}</div>
        {sub && <div style={{ display: "flex", fontSize: 36, color: "#94a3b8", marginTop: 8 }}>{sub}</div>}
        <div style={{ display: "flex", alignItems: "baseline", marginTop: 24 }}>
          <div style={{ display: "flex", fontSize: 112, fontWeight: 700, color }}>
            {alert.delta_mph === null ? "--" : `${signedMph(alert.delta_mph)} mph`}
          </div>
          <div style={{ display: "flex", fontSize: 40, color: "#cbd5e1", marginLeft: 40 }}>
            {mph(alert.baseline_mph)} to {mph(alert.recent_mph)} mph
          </div>
        </div>
      </div>
      {footer}
    </div>,
    size,
  );
}
