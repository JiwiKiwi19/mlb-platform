import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LivePitchTable, PitcherMeta, StrikeZoneView } from "@/components/live";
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

  const choose = (label: string, value: string) =>
    fireEvent.change(screen.getByRole("combobox", { name: label }), { target: { value } });
  const logRows = () =>
    within(screen.getByRole("region", { name: "Pitch log" }))
      .getAllByRole<HTMLTableRowElement>("row")
      .slice(1);

  it("filters the dots and log together, keeping pitch numbers", () => {
    setup(<StrikeZoneView basePath="/strike-zone" selected="453286" />);
    expect(screen.getByRole("status")).toHaveTextContent("Showing 2 of 2 pitches");

    choose("Pitch group", "offspeed");

    expect(screen.getByRole("status")).toHaveTextContent("Showing 1 of 2 pitches");
    expect(screen.getByRole("group", { name: "Strike zone with 1 pitch locations" })).toBeInTheDocument();
    expect(logRows()).toHaveLength(1);
    expect(logRows()[0]).toHaveTextContent("Changeup83.0IN ZONE");
    expect(logRows()[0].cells[0]).toHaveTextContent("1");
    expect(screen.getByRole("button", { name: "Changeup, 83.0 mph, Pitch #1, IN ZONE" })).toBeInTheDocument();
  });

  it("sorts the log by velocity and keeps the sort and selection through live updates", () => {
    setup(<StrikeZoneView basePath="/strike-zone" selected="453286" />);
    choose("Sort by", "velocity-asc");
    expect(logRows()[0]).toHaveTextContent("Changeup");
    fireEvent.click(screen.getByRole("button", { name: /Changeup/ }));

    act(() => fakeSupabase.channelFor("live_pitches").emitInsert(makePitch({ id: 4, ...scherzer, speed_mph: 99 })));

    return waitFor(() => {
      // [pitch number, velocity]
      expect(logRows().map((r) => [r.cells[0].textContent, r.cells[3].textContent])).toEqual([
        ["1", "83.0"],
        ["2", "94.5"],
        ["3", "99.0"],
      ]);
      expect(screen.getByRole("combobox", { name: "Sort by" })).toHaveValue("velocity-asc");
      expect(logRows()[0]).toHaveAttribute("aria-current", "true");
      expect(screen.getByRole("dialog")).toHaveTextContent("Pitch #1");
    });
  });

  it("deselects a pitch that gets filtered out", () => {
    setup(<StrikeZoneView basePath="/strike-zone" selected="453286" />);
    fireEvent.click(screen.getByRole("button", { name: /Changeup/ }));

    choose("Pitch group", "fastball");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    choose("Pitch group", "all");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(logRows().every((r) => !r.hasAttribute("aria-current"))).toBe(true);
  });

  it("shows an empty state that resets the filters but not the sort", () => {
    setup(<StrikeZoneView basePath="/strike-zone" selected="453286" />);
    choose("Sort by", "velocity-desc");
    choose("Zone (by location)", "out");

    expect(screen.getByRole("status")).toHaveTextContent("Showing 0 of 2 pitches");
    expect(screen.getByText("No pitches match these filters.")).toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Pitch log" })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Reset filters" }));
    expect(logRows()).toHaveLength(2);
    expect(screen.getByRole("combobox", { name: "Zone (by location)" })).toHaveValue("all");
    expect(screen.getByRole("combobox", { name: "Sort by" })).toHaveValue("velocity-desc");
  });

  it("resets the controls when the pitcher changes", () => {
    const view = (selected: string) => (
      <LivePitchesProvider initialPitches={pitches}>
        <StrikeZoneView basePath="/strike-zone" selected={selected} />
      </LivePitchesProvider>
    );
    const { rerender } = render(view("453286"));
    choose("Pitch group", "offspeed");

    rerender(view("Paul Sewald"));
    expect(screen.getByRole("combobox", { name: "Pitch group" })).toHaveValue("all");
  });

  describe("selecting from the pitch log", () => {
    const scrollIntoView = vi.fn();
    let reducedMotion = false;
    // jsdom has neither, and lays nothing out: every box is at 0, under the page header, so "off screen".
    beforeEach(() => {
      reducedMotion = false;
      scrollIntoView.mockClear();
      Element.prototype.scrollIntoView = scrollIntoView;
      vi.stubGlobal("matchMedia", () => ({ matches: reducedMotion }));
    });
    afterEach(() => {
      vi.unstubAllGlobals();
      vi.restoreAllMocks();
    });

    const rowButton = (n: number) => screen.getByRole("button", { name: `Show pitch #${n} on the plot` });
    const popup = () => screen.queryByRole("dialog", { name: "Pitch details" });

    it("selects like a dot click, and a second click deselects", () => {
      setup(<StrikeZoneView basePath="/strike-zone" selected="453286" />);
      const row = logRows()[1];

      fireEvent.click(row.cells[3]); // anywhere in the row
      expect(row).toHaveAttribute("aria-current", "true");
      expect(rowButton(1)).toHaveAttribute("aria-pressed", "true");
      expect(screen.getByRole("button", { name: /Changeup, 83\.0 mph/ })).toHaveAttribute("aria-pressed", "true");
      expect(screen.getByTestId("selected-pitch-marker")).toBeInTheDocument();
      expect(popup()).toHaveTextContent("83.0 mph");

      fireEvent.click(rowButton(1)); // what Enter and Space do on a button
      expect(row).not.toHaveAttribute("aria-current");
      expect(popup()).not.toBeInTheDocument();
    });

    it("closes on Escape", () => {
      setup(<StrikeZoneView basePath="/strike-zone" selected="453286" />);
      fireEvent.click(rowButton(2));
      fireEvent.keyDown(document.body, { key: "Escape" });
      expect(popup()).not.toBeInTheDocument();
      expect(rowButton(2)).toHaveAttribute("aria-pressed", "false");
    });

    it("scrolls an off-screen plot into view, without motion when asked to", () => {
      setup(<StrikeZoneView basePath="/strike-zone" selected="453286" />);
      fireEvent.click(rowButton(1));
      expect(scrollIntoView.mock.contexts[0]).toBe(screen.getByRole("figure"));
      expect(scrollIntoView).toHaveBeenLastCalledWith({ block: "nearest", behavior: "smooth" });

      reducedMotion = true;
      fireEvent.click(rowButton(2));
      expect(scrollIntoView).toHaveBeenLastCalledWith({ block: "nearest", behavior: "instant" });

      fireEvent.click(rowButton(2)); // deselecting doesn't scroll
      expect(scrollIntoView).toHaveBeenCalledTimes(2);
    });

    it("centres the dot when the viewport is too short for the whole plot", () => {
      vi.spyOn(HTMLElement.prototype, "offsetHeight", "get").mockReturnValue(2000);
      setup(<StrikeZoneView basePath="/strike-zone" selected="453286" />);
      fireEvent.click(rowButton(1));
      expect(scrollIntoView.mock.contexts[0]).toBe(screen.getByTestId("selected-pitch-marker"));
      expect(scrollIntoView).toHaveBeenLastCalledWith({ block: "center", behavior: "smooth" });
    });

    it("leaves the page alone when the plot is in view, or the dot was clicked", () => {
      setup(<StrikeZoneView basePath="/strike-zone" selected="453286" />);
      fireEvent.click(screen.getByRole("button", { name: /Changeup, 83\.0 mph/ }));
      expect(scrollIntoView).not.toHaveBeenCalled();

      vi.spyOn(Element.prototype, "getBoundingClientRect").mockReturnValue({ top: 100, bottom: 200 } as DOMRect);
      fireEvent.click(rowButton(2));
      expect(popup()).toBeInTheDocument();
      expect(scrollIntoView).not.toHaveBeenCalled();
    });

    it.each([
      ["a missing", { zone_x: null }, /has no recorded location/],
      ["an off-chart", { zone_x: 9 }, /is outside the plotted area/],
    ])("highlights the row and explains %s location", (_, location, note) => {
      render(
        <LivePitchesProvider initialPitches={[makePitch({ ...scherzer, ...location })]}>
          <StrikeZoneView basePath="/strike-zone" selected="453286" />
        </LivePitchesProvider>,
      );
      fireEvent.click(rowButton(1));
      expect(logRows()[0]).toHaveAttribute("aria-current", "true");
      expect(screen.getByText(note)).toHaveTextContent("Pitch #1");
      expect(popup()).not.toBeInTheDocument();

      fireEvent.keyDown(document.body, { key: "Escape" });
      expect(screen.queryByText(note)).not.toBeInTheDocument();
      expect(logRows()[0]).not.toHaveAttribute("aria-current");
    });
  });

  it("offers no row buttons on the overview log", () => {
    setup(<LivePitchTable />);
    fireEvent.click(logRows()[0]);
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
    expect(logRows()[0]).not.toHaveAttribute("aria-current");
    expect(logRows()[0]).not.toHaveClass("cursor-pointer");
  });

  it("numbers each pitcher's pitches separately on the overview log", () => {
    setup(<LivePitchTable />);
    // Sewald's first, then Scherzer's second and first.
    expect(logRows().map((r) => r.cells[0].textContent)).toEqual(["1", "2", "1"]);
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

  describe("peak velocity toggle", () => {
    const scrollIntoView = vi.fn();
    let reducedMotion = false;
    // jsdom has neither.
    beforeEach(() => {
      reducedMotion = false;
      scrollIntoView.mockClear();
      Element.prototype.scrollIntoView = scrollIntoView;
      vi.stubGlobal("matchMedia", () => ({ matches: reducedMotion }));
    });

    const toggle = () => screen.getByRole("button", { name: /peak velocity .* show on chart/i });
    const chart = () => screen.getByRole("img", { name: /velocity by pitch type/i });
    const insert = (speed_mph: number, pitch_type = "Slider") =>
      act(() =>
        fakeSupabase.channelFor("live_pitches").emitInsert(makePitch({ id: 4, ...scherzer, speed_mph, pitch_type })),
      );

    it("is the only interactive metric card and turns the highlight on and off", () => {
      setup(<VelocityView basePath="/velocity" selected="453286" />);
      expect(screen.getAllByRole("button")).toEqual([toggle()]);
      expect(toggle()).toHaveAttribute("aria-pressed", "false");
      expect(toggle()).toHaveAccessibleName("Peak Velocity 94.5 mph, show on chart");
      expect(chart()).not.toHaveAccessibleName(/peak highlighted/i);

      fireEvent.click(toggle());
      expect(toggle()).toHaveAttribute("aria-pressed", "true");
      expect(chart()).toHaveAccessibleName(/Peak highlighted: 94\.5 mph Four-Seam Fastball · pitch 2$/);
      expect(scrollIntoView).toHaveBeenCalledWith({ block: "nearest", behavior: "smooth" });

      fireEvent.click(toggle());
      expect(toggle()).toHaveAttribute("aria-pressed", "false");
      expect(chart()).not.toHaveAccessibleName(/peak highlighted/i);
    });

    it("turns off on Escape, and scrolls without motion when asked to", () => {
      reducedMotion = true;
      setup(<VelocityView basePath="/velocity" selected="453286" />);
      fireEvent.click(toggle());
      expect(scrollIntoView).toHaveBeenCalledWith({ block: "nearest", behavior: "instant" });

      fireEvent.keyDown(document.body, { key: "Escape" });
      expect(toggle()).toHaveAttribute("aria-pressed", "false");
    });

    it("lists every pitch tied for the peak and follows a new one", async () => {
      setup(<VelocityView basePath="/velocity" selected="453286" />);
      fireEvent.click(toggle());

      insert(94.5);
      await waitFor(() =>
        expect(chart()).toHaveAccessibleName(/94\.5 mph Four-Seam Fastball · pitch 2 Slider · pitch 3$/),
      );

      act(() => fakeSupabase.channelFor("live_pitches").emitInsert(makePitch({ id: 5, ...scherzer, speed_mph: 99 })));
      await waitFor(() =>
        expect(chart()).toHaveAccessibleName(/Peak highlighted: 99\.0 mph Four-Seam Fastball · pitch 4$/),
      );
      expect(toggle()).toHaveAttribute("aria-pressed", "true");
    });

    it("resets when the pitcher changes", () => {
      const view = (selected: string) => (
        <LivePitchesProvider initialPitches={pitches}>
          <VelocityView basePath="/velocity" selected={selected} />
        </LivePitchesProvider>
      );
      const { rerender } = render(view("453286"));
      fireEvent.click(toggle());

      rerender(view("Paul Sewald"));
      expect(toggle()).toHaveAttribute("aria-pressed", "false");
      rerender(view("453286"));
      expect(toggle()).toHaveAttribute("aria-pressed", "false");
    });

    it("isn't offered when no pitch has a measured speed", () => {
      render(
        <LivePitchesProvider initialPitches={[makePitch({ ...scherzer, speed_mph: null })]}>
          <VelocityView basePath="/velocity" selected="453286" />
        </LivePitchesProvider>,
      );
      expect(screen.queryByRole("button")).not.toBeInTheDocument();
    });
  });

  it("charts the most recent pitcher on the overview", () => {
    setup(<LiveVelocityChart />);
    expect(screen.getByRole("heading", { name: "Paul Sewald · Pitch Speed" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "All pitchers" })).toHaveAttribute("href", "/velocity");
  });
});
