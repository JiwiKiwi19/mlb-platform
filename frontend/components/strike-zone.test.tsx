import { fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { describe, expect, it, vi } from "vitest";
import { StrikeZone } from "@/components/strike-zone";
import type { Pitch } from "@/lib/types";
import { makePitch } from "@/test/factories";

function Selectable({ pitches }: { pitches: Pitch[] }) {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  return <StrikeZone pitches={pitches} selectedId={selectedId} onSelect={setSelectedId} />;
}

const slider = () => makePitch({ pitch_type: "Slider", speed_mph: null, inning: 3, zone_eval: "OUT OF ZONE" });
const fastball = () => makePitch({ speed_mph: 97.24, zone_x: 0.5 });
const dot = (name: RegExp) => screen.getByRole("button", { name });
const popup = () => screen.queryByRole("dialog", { name: "Pitch details" });

describe("StrikeZone", () => {
  it("highlights the first (newest) pitch and fades the rest", () => {
    const newest = makePitch({ zone_x: 0.5, zone_z: 3.0 });
    const older = makePitch({ zone_x: -0.5, zone_z: 2.0 });
    render(<StrikeZone pitches={[newest, older]} />);

    const latest = screen.getByTestId("latest-pitch-dot");
    const history = screen.getAllByTestId("pitch-dot");
    expect(history).toHaveLength(1);
    // newest is right of center (x = 0.5) and higher (z = 3.0) than the older dot.
    expect(Number(latest.getAttribute("cx"))).toBeGreaterThan(Number(history[0].getAttribute("cx")));
    expect(Number(latest.getAttribute("cy"))).toBeLessThan(Number(history[0].getAttribute("cy")));
  });

  it("colours strikes and balls differently", () => {
    render(<StrikeZone pitches={[makePitch({ zone_eval: "IN ZONE" }), makePitch({ zone_eval: "OUT OF ZONE" })]} />);
    expect(screen.getByTestId("latest-pitch-dot").getAttribute("fill")).not.toBe(
      screen.getByTestId("pitch-dot").getAttribute("fill"),
    );
  });

  it("skips pitches without a location instead of plotting them at the origin", () => {
    render(<StrikeZone pitches={[makePitch({ zone_x: null }), makePitch({ zone_z: null }), makePitch()]} />);
    expect(screen.queryByTestId("latest-pitch-dot")).not.toBeInTheDocument();
    expect(screen.getAllByTestId("pitch-dot")).toHaveLength(1);
  });

  it("renders an empty zone", () => {
    render(<StrikeZone pitches={[]} />);
    expect(screen.getByRole("img", { name: /0 pitch locations/ })).toBeInTheDocument();
  });
});

describe("StrikeZone selection", () => {
  it("has no buttons without onSelect", () => {
    render(<StrikeZone pitches={[makePitch()]} />);
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });

  it("has no button for a pitch outside the drawn area", () => {
    render(<Selectable pitches={[makePitch({ zone_x: 4 }), slider()]} />);
    expect(screen.getAllByRole("button")).toHaveLength(1);
  });

  it("shows the clicked pitch in a pop-up and marks its dot", () => {
    render(<Selectable pitches={[fastball(), slider()]} />);
    expect(popup()).not.toBeInTheDocument();

    fireEvent.click(dot(/^Slider, -- mph, inning 3, OUT OF ZONE$/));
    expect(popup()).toHaveTextContent("-- mphSliderInning 3 · OUT OF ZONE");
    expect(dot(/^Slider/)).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByTestId("selected-pitch-marker")).toBeInTheDocument();

    fireEvent.click(dot(/97\.2 mph/));
    expect(popup()).toHaveTextContent("97.2 mph");
    expect(dot(/^Slider/)).toHaveAttribute("aria-pressed", "false");
  });

  it.each([
    ["the close button", () => fireEvent.click(screen.getByRole("button", { name: "Close pitch details" }))],
    ["Escape", () => fireEvent.keyDown(window, { key: "Escape" })],
    ["a second click on the dot", () => fireEvent.click(dot(/^Slider/))],
    ["a click on empty zone space", () => fireEvent.click(screen.getByRole("group"))],
  ])("closes with %s", (_, close) => {
    render(<Selectable pitches={[slider()]} />);
    fireEvent.click(dot(/^Slider/));
    close();
    expect(popup()).not.toBeInTheDocument();
  });

  it("is a single tab stop with arrow keys between dots, activated by Enter and Space", () => {
    render(<Selectable pitches={[fastball(), slider()]} />);
    const newest = dot(/97\.2/);
    const older = dot(/^Slider/);
    expect(newest).toHaveAttribute("tabindex", "0");
    expect(older).toHaveAttribute("tabindex", "-1");

    newest.focus();
    fireEvent.keyDown(newest, { key: "ArrowDown" });
    expect(older).toHaveFocus();
    expect(older).toHaveAttribute("tabindex", "0");

    fireEvent.keyDown(older, { key: "Enter" });
    expect(popup()).toHaveTextContent("Slider");
    fireEvent.keyDown(older, { key: " " });
    expect(popup()).not.toBeInTheDocument();
  });

  it("returns focus to the dot when the close button is used", () => {
    render(<Selectable pitches={[slider()]} />);
    fireEvent.click(dot(/^Slider/));
    fireEvent.click(screen.getByRole("button", { name: "Close pitch details" }));
    expect(dot(/^Slider/)).toHaveFocus();
  });

  it("gives a pointer click to the nearest dot when tap targets overlap", () => {
    // The two dots are about 6 viewBox units apart; the slider is drawn underneath.
    const near = makePitch({ pitch_type: "Curveball", zone_x: 0.07 });
    render(<Selectable pitches={[near, slider()]} />);
    const svg = screen.getByRole("group");
    vi.spyOn(svg, "getBoundingClientRect").mockReturnValue({ left: 0, top: 0, width: 300, height: 320 } as DOMRect);

    // Lands on the curveball's target, but the pointer is at the slider's centre (150, 160).
    fireEvent.click(dot(/^Curveball/), { detail: 1, clientX: 150, clientY: 160 });
    expect(popup()).toHaveTextContent("Slider");
  });
});
