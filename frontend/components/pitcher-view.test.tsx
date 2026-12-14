import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { PitcherMeta, StrikeZoneView } from "@/components/live";
import { LiveVelocityChart, VelocityView } from "@/components/live-velocity-chart";
import { LivePitchesProvider } from "@/components/providers/live-pitches-provider";
import type { Pitch } from "@/lib/types";
import { fakeSupabase } from "@/test/fake-supabase";
import { makePitch } from "@/test/factories";

vi.mock("@/lib/supabase/client", async () => {
  const { fakeSupabase } = await import("@/test/fake-supabase");
  return { getBrowserSupabase: () => fakeSupabase.client };
});

vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

const scherzer = { pitcher_id: "453286", pitcher_full_name: "Max Scherzer" };
const sewald = { pitcher_id: null, pitcher_full_name: "Paul Sewald" };
// Newest first.
const pitches: Pitch[] = [
  makePitch({ id: 3, ...sewald, pitch_type: "Slider", speed_mph: 84 }),
  makePitch({ id: 2, ...scherzer, speed_mph: 94.5 }),
  makePitch({ id: 1, ...scherzer, pitch_type: "Changeup", speed_mph: 83 }),
];

const setup = (ui: React.ReactNode) => render(<LivePitchesProvider initialPitches={pitches}>{ui}</LivePitchesProvider>);
const cards = () => within(screen.getByRole("navigation", { name: "Pitchers" }));

beforeEach(() => fakeSupabase.reset());

describe("pitcher views", () => {
  it("shows one linked card per pitcher, in order of appearance, when none is selected", () => {
    setup(<VelocityView basePath="/velocity" />);

    const links = cards().getAllByRole("link");
    expect(links.map((l) => l.getAttribute("href"))).toEqual([
      "/velocity?pitcher=453286",
      "/velocity?pitcher=Paul%20Sewald",
    ]);
    expect(links[0]).toHaveTextContent("Max Scherzer2 pitches · Top 94.5 mph");
    expect(links[0]).toHaveTextContent("Changeup 1");
    expect(screen.getByText(/select a pitcher/i)).toBeInTheDocument();
    expect(screen.queryByRole("img")).not.toBeInTheDocument();
  });

  it("shows only the selected pitcher's velocity data, with a way back", () => {
    setup(<VelocityView basePath="/velocity" selected="453286" />);

    expect(
      screen.getByRole("img", { name: "Velocity by pitch type, 2 pitches: Changeup, Four-Seam Fastball" }),
    ).toBeInTheDocument();
    expect(cards().getByRole("link", { name: /all pitchers/i })).toHaveAttribute("href", "/velocity");
    expect(cards().getByRole("link", { name: /max scherzer/i })).toHaveAttribute("aria-current", "page");
  });

  it("shows only the selected pitcher's strike zone and pitch log", () => {
    setup(<StrikeZoneView basePath="/strike-zone" selected="Paul Sewald" />);

    expect(screen.getByRole("group", { name: "Strike zone with 1 pitch locations" })).toBeInTheDocument();
    const log = within(screen.getByRole("region", { name: "Pitch log" }));
    expect(log.getAllByRole("row")).toHaveLength(2); // header + one pitch
  });

  it("falls back to the cards for an unknown pitcher", () => {
    setup(<StrikeZoneView basePath="/strike-zone" selected="nobody" />);
    expect(screen.getByText(/select a pitcher/i)).toBeInTheDocument();
    expect(screen.queryByRole("img")).not.toBeInTheDocument();
  });

  it("scopes header stats to the selected pitcher", () => {
    setup(<PitcherMeta items={["top"]} selected="Paul Sewald" />);
    expect(screen.getByText("84.0 mph")).toBeInTheDocument();
  });

  it("keeps updating the selected pitcher as pitches arrive", async () => {
    setup(<StrikeZoneView basePath="/strike-zone" selected="453286" />);

    act(() => fakeSupabase.channelFor("live_pitches").emitInsert(makePitch({ id: 4, ...scherzer })));

    expect(await screen.findByRole("group", { name: "Strike zone with 3 pitch locations" })).toBeInTheDocument();
  });

  it("links a clicked dot to its row and keeps it through live updates", () => {
    setup(<StrikeZoneView basePath="/strike-zone" selected="453286" />);
    const rows = () => within(screen.getByRole("region", { name: "Pitch log" })).getAllByRole("row");

    fireEvent.click(screen.getByRole("button", { name: /Changeup, 83\.0 mph/ }));
    expect(screen.getByRole("dialog", { name: "Pitch details" })).toHaveTextContent("83.0 mph");
    expect(rows()[2]).toHaveAttribute("aria-current", "true");

    act(() => fakeSupabase.channelFor("live_pitches").emitInsert(makePitch({ id: 4, ...scherzer })));
    return waitFor(() => {
      expect(rows()).toHaveLength(4);
      expect(rows()[3]).toHaveAttribute("aria-current", "true");
      expect(screen.getByRole("dialog")).toHaveTextContent("Changeup");
    });
  });

  it("clears the selection when the pitcher changes", () => {
    const view = (selected: string) => (
      <LivePitchesProvider initialPitches={pitches}>
        <StrikeZoneView basePath="/strike-zone" selected={selected} />
      </LivePitchesProvider>
    );
    const { rerender } = render(view("453286"));
    fireEvent.click(screen.getByRole("button", { name: /Changeup/ }));

    rerender(view("Paul Sewald"));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    rerender(view("453286"));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("charts the most recent pitcher on the overview", () => {
    setup(<LiveVelocityChart />);
    expect(screen.getByRole("heading", { name: "Paul Sewald · Pitch Speed" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "All pitchers" })).toHaveAttribute("href", "/velocity");
  });
});
