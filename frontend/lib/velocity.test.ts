import { describe, expect, it } from "vitest";
import { buildVelocitySeries, peakLabel, peakPoints, pitchStyle } from "@/lib/velocity";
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

describe("peak", () => {
  const point = (n: number, speed: number | null, type = "Sinker") => ({ n, speed, type });

  it("is every pitch tied for the fastest measured speed", () => {
    const points = [point(1, 97), point(2, null), point(3, 95), point(4, 97, "Slider")];
    expect(peakPoints(points)).toEqual([points[0], points[3]]);
    expect(peakPoints([point(1, null)])).toEqual([]);
  });

  it("is labelled by speed, type and pitch number, wrapping long ties", () => {
    expect(peakLabel([])).toEqual([]);
    expect(peakLabel([point(1, 97)])).toEqual(["97.0 mph", "Sinker · pitch 1"]);
    expect(peakLabel([1, 2, 3, 4, 5].map((n) => point(n, 97)))).toEqual([
      "97.0 mph",
      "Sinker · pitches 1, 2, 3, 4,",
      "5",
    ]);
  });
});
