import { describe, expect, it } from "vitest";
import { buildVelocitySeries, pitchStyle } from "@/lib/velocity";
import { makePitch } from "@/test/factories";

describe("buildVelocitySeries", () => {
  it("numbers pitches oldest first and lists one series per measured type", () => {
    const newestFirst = [
      makePitch({ pitch_type: "Slider", speed_mph: 85 }),
      makePitch({ pitch_type: "Curveball", speed_mph: null }),
      makePitch({ speed_mph: 95 }),
    ];
    expect(buildVelocitySeries(newestFirst)).toEqual({
      points: [
        { n: 1, speed: 95, type: "Four-Seam Fastball" },
        { n: 2, speed: null, type: "Curveball" },
        { n: 3, speed: 85, type: "Slider" },
      ],
      types: ["Four-Seam Fastball", "Slider"],
      domain: [82, 98],
      measured: 2,
    });
  });

  it("has a default domain when nothing is measured", () => {
    expect(buildVelocitySeries([])).toMatchObject({ types: [], domain: [70, 105], measured: 0 });
  });

  it("styles a pitch type by name, with a fallback for rare types", () => {
    expect(pitchStyle("Slider")).toEqual(pitchStyle("Slider"));
    expect(pitchStyle("Slider").color).not.toBe(pitchStyle("Sinker").color);
    expect(pitchStyle("Eephus")).toEqual(pitchStyle("Unknown"));
  });
});
