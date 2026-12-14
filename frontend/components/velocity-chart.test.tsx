import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { VelocityChart } from "@/components/velocity-chart";
import { makePitch } from "@/test/factories";

describe("VelocityChart", () => {
  it("shows an empty state when no pitch has a measured speed", () => {
    render(<VelocityChart pitches={[makePitch({ speed_mph: null })]} />);
    expect(screen.getByText(/waiting for velocity data/i)).toBeInTheDocument();
  });

  it("has a legend entry per pitch type", () => {
    render(<VelocityChart pitches={[makePitch({ pitch_type: "Slider" }), makePitch()]} />);
    const legend = screen.getByRole("list", { name: "Pitch types" });
    expect(
      within(legend)
        .getAllByRole("listitem")
        .map((li) => li.textContent),
    ).toEqual(["Four-Seam Fastball", "Slider"]);
  });

  it("plots only measured pitches", () => {
    render(<VelocityChart pitches={[makePitch(), makePitch({ speed_mph: null }), makePitch()]} />);
    expect(
      screen.getByRole("img", { name: "Velocity by pitch type, 2 pitches: Four-Seam Fastball" }),
    ).toBeInTheDocument();
  });
});
