import { render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { AlertList } from "@/components/alert-list";
import { makeAlert } from "@/test/factories";

vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

describe("AlertList", () => {
  it("shows an empty state", () => {
    render(<AlertList alerts={[]} />);
    expect(screen.getByText(/no alerts yet/i)).toBeInTheDocument();
  });

  it("renders each alert with severity, pitcher, time, and velocity detail", () => {
    const alerts = [
      makeAlert({ severity: "critical", pitcher_name: "José Berríos", delta_mph: -3.1 }),
      makeAlert({ pitcher_name: null, pitcher_id: "42", baseline_mph: null }),
    ];
    render(<AlertList alerts={alerts} />);

    const items = within(screen.getByRole("list", { name: "Alerts" })).getAllByRole("listitem");
    expect(items).toHaveLength(2);

    const first = within(items[0]);
    expect(first.getByText("José Berríos")).toBeInTheDocument();
    expect(first.getByText("Critical")).toBeInTheDocument();
    expect(first.getByText("19:40:00 ET")).toBeInTheDocument();
    expect(first.getByText(/baseline 95.0 → recent 93.2 mph/)).toBeInTheDocument();
    expect(first.getByText("-3.1")).toHaveClass("text-destructive");
    expect(first.getByRole("link", { name: /share alert for josé berríos/i })).toHaveAttribute(
      "href",
      `/alerts/${alerts[0].id}`,
    );

    const second = within(items[1]);
    expect(second.getByText("Pitcher 42")).toBeInTheDocument();
    expect(second.queryByText(/baseline/)).not.toBeInTheDocument();
  });

  it("badges replayed alerts only", () => {
    render(<AlertList alerts={[makeAlert({ pitch_unique_id: "replay:ab12:1_0_1" }), makeAlert()]} />);

    const [replayed, live] = screen.getAllByRole("listitem");
    expect(within(replayed).getByText("Replay")).toBeInTheDocument();
    expect(within(live).queryByText("Replay")).not.toBeInTheDocument();
  });

  it("shows a spike delta with an explicit plus sign and no destructive color", () => {
    render(
      <AlertList
        alerts={[makeAlert({ alert_type: "Velocity Spike", severity: "info", recent_mph: 98.4, delta_mph: 3.4 })]}
      />,
    );
    const delta = screen.getByText("+3.4");
    expect(delta).not.toHaveClass("text-destructive");
    expect(delta).toHaveClass("text-accent");
  });
});
