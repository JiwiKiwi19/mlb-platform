import { describe, expect, it } from "vitest";
import { groupPitchers, latestGamePitches, pitchNumbers } from "@/lib/pitchers";
import { makePitch } from "@/test/factories";

const scherzer = { pitcher_id: "1", pitcher_full_name: "Max Scherzer" };
const fluharty = { pitcher_id: "2", pitcher_full_name: "Mason Fluharty" };

describe("groupPitchers", () => {
  it("handles an empty buffer", () => {
    expect(groupPitchers([])).toEqual([]);
  });

  it("keeps only the latest game, in order of appearance, with newest-first pitches", () => {
    const old = makePitch({ game_id: 1, pitcher_id: "9" });
    const first = makePitch({ game_id: 2, ...scherzer });
    const second = makePitch({ game_id: 2, ...fluharty, speed_mph: 93 });
    const third = makePitch({ game_id: 2, ...scherzer, speed_mph: 96 });

    const groups = groupPitchers([third, second, first, old]);

    expect(groups.map((g) => g.name)).toEqual(["Max Scherzer", "Mason Fluharty"]);
    expect(groups[0].pitches).toEqual([third, first]);
    expect(groups[0].stats).toMatchObject({ count: 2, maxVelocity: 96 });
  });

  it("falls back to the name when there is no pitcher id", () => {
    const [group] = groupPitchers([makePitch({ pitcher_id: null, pitcher_full_name: "Paul Sewald" })]);
    expect(group.key).toBe("Paul Sewald");
  });

  it("does not mix a replay run with the original game or an earlier run", () => {
    const original = makePitch({ unique_id: "1_0_1" });
    const earlier = makePitch({ unique_id: "replay:aaaa:1_0_1" });
    const current = makePitch({ unique_id: "replay:bbbb:1_0_1" });
    expect(latestGamePitches([current, earlier, original])).toEqual([current]);
    expect(latestGamePitches([original, current])).toEqual([original]);
  });
});

describe("pitchNumbers", () => {
  it("counts each pitcher's pitches from 1, oldest first", () => {
    // Newest first.
    const pitches = [makePitch(scherzer), makePitch(fluharty), makePitch(scherzer)];
    const numbers = pitchNumbers(pitches);
    expect(pitches.map((p) => numbers.get(p.unique_id))).toEqual([2, 1, 1]);
  });

  it("restarts for another game and for each replay run", () => {
    const pitches = [
      makePitch({ unique_id: "replay:bbbb:1_0_1", ...scherzer }),
      makePitch({ unique_id: "replay:aaaa:1_0_2", ...scherzer }),
      makePitch({ unique_id: "replay:aaaa:1_0_1", ...scherzer }),
      makePitch({ game_id: 2, ...scherzer }),
      makePitch({ unique_id: "1_0_1", ...scherzer }),
    ];
    const numbers = pitchNumbers(pitches);
    expect(pitches.map((p) => numbers.get(p.unique_id))).toEqual([1, 2, 1, 1, 1]);
  });
});
