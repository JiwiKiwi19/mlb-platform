import { render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { PitchTable } from "@/components/pitch-table";
import { makePitch } from "@/test/factories";

describe("PitchTable", () => {
  it("shows an empty state", () => {
    render(<PitchTable pitches={[]} pitchNumbers={new Map()} />);
    expect(screen.getByText(/waiting for stream data/i)).toBeInTheDocument();
  });

  it("scrolls inside a focusable, labelled region", () => {
    render(<PitchTable pitches={[makePitch()]} pitchNumbers={new Map()} />);
    const region = screen.getByRole("region", { name: "Pitch log" });
    expect(region).toHaveClass("max-h-128", "overflow-auto");
    expect(region).toHaveAttribute("tabindex", "0");
  });

  it("renders one row per pitch with formatted values", () => {
    const first97 = makePitch({ speed_mph: 97.24, zone_eval: "IN ZONE", timestamp: "2026-07-01T23:05:09Z" });
    const unmeasured = makePitch({ pitcher_full_name: "José Berríos", speed_mph: null, zone_eval: "OUT OF ZONE" });
    render(<PitchTable pitches={[first97, unmeasured]} pitchNumbers={new Map([[first97.unique_id, 7]])} />);

    expect(screen.getByRole("columnheader", { name: "Pitch #" })).toBeInTheDocument();
    expect(screen.queryByRole("columnheader", { name: "Inn" })).not.toBeInTheDocument();

    const rows = screen.getAllByRole("row").slice(1); // skip header
    expect(rows).toHaveLength(2);

    const first = within(rows[0]);
    expect(first.getByText("19:05:09")).toBeInTheDocument();
    expect(first.getByText("97.2")).toHaveClass("text-red-500"); // ≥ 96 mph is highlighted
    expect(first.getByText("7")).toBeInTheDocument();
    expect(first.getByText("IN ZONE")).toBeInTheDocument();

    const second = within(rows[1]);
    expect(second.getByText("José Berríos")).toBeInTheDocument();
    expect(second.getAllByText("--")).toHaveLength(2); // unmeasured speed and unknown pitch number
    expect(second.getByText("OUT OF ZONE")).toBeInTheDocument();
  });

  it("marks only the selected row", () => {
    const [a, b] = [makePitch(), makePitch()];
    const numbers = new Map<string, number>();
    const { rerender } = render(<PitchTable pitches={[a, b]} pitchNumbers={numbers} selectedId={b.unique_id} />);
    const rows = () => screen.getAllByRole("row").slice(1);
    expect(rows()[0]).not.toHaveAttribute("aria-current");
    expect(rows()[1]).toHaveAttribute("aria-current", "true");

    rerender(<PitchTable pitches={[a, b]} pitchNumbers={numbers} selectedId={null} />);
    expect(rows()[1]).not.toHaveAttribute("aria-current");
  });

  it("scrolls the log, not the page, to a selected row below or under the sticky header", () => {
    const pitch = makePitch();
    const numbers = new Map<string, number>();
    const { rerender } = render(<PitchTable pitches={[pitch]} pitchNumbers={numbers} />);
    const region = screen.getByRole("region", { name: "Pitch log" });
    const box = (top: number, bottom: number) => ({ top, bottom }) as DOMRect;
    const row = screen.getAllByRole("row")[1];
    const rowBox = vi.spyOn(row, "getBoundingClientRect");
    vi.spyOn(region, "getBoundingClientRect").mockReturnValue(box(100, 400));
    Object.defineProperty(region, "clientHeight", { value: 300 });
    Object.defineProperty(screen.getAllByRole("columnheader")[0], "offsetHeight", { value: 40 });
    const select = (id: string | null) =>
      rerender(<PitchTable pitches={[pitch]} pitchNumbers={numbers} selectedId={id} />);

    region.scrollTop = 500;
    rowBox.mockReturnValue(box(430, 470)); // below the visible area
    select(pitch.unique_id);
    expect(region.scrollTop).toBe(570);

    select(null);
    rowBox.mockReturnValue(box(110, 150)); // hidden behind the header
    select(pitch.unique_id);
    expect(region.scrollTop).toBe(540);
  });
});
