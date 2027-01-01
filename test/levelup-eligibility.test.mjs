import { describe, expect, it } from "vitest";
import { hatAction, levelUpBlocker } from "../scripts/levelup/eligibility.mjs";

describe("hatAction", () => {
  const base = { level: 1, xp: 310, nextXp: 300, milestone: false, unlocked: false };

  it("offers level-up on a locked or unlocked sheet once the XP is there", () => {
    expect(hatAction(base)).toBe("levelup");
    expect(hatAction({ ...base, unlocked: true })).toBe("levelup");
    expect(hatAction({ ...base, xp: 300 })).toBe("levelup");
  });

  it("shows nothing before the XP is there", () => {
    expect(hatAction({ ...base, xp: 299, unlocked: true })).toBeNull();
  });

  it("needs an unlocked sheet for milestone levelling, whatever the XP", () => {
    expect(hatAction({ ...base, milestone: true })).toBeNull();
    expect(hatAction({ ...base, milestone: true, xp: 0, unlocked: true })).toBe("levelup");
  });

  it("keeps creation for a level 0 unlocked sheet", () => {
    expect(hatAction({ ...base, level: 0, unlocked: true })).toBe("create");
    expect(hatAction({ ...base, level: 0 })).toBeNull();
  });

  it("stops at level 20", () => {
    expect(hatAction({ ...base, level: 20, nextXp: Infinity, unlocked: true, milestone: true })).toBeNull();
  });
});

describe("levelUpBlocker", () => {
  it("allows a single class of the world's rules, 2014 or 2024", () => {
    expect(levelUpBlocker([{ rules: "2024" }], "2024")).toBeNull();
    expect(levelUpBlocker([{ rules: "2014" }], "2014")).toBeNull();
    expect(levelUpBlocker([{}], "2014")).toBeNull();
  });

  it("refuses what isn't built", () => {
    expect(levelUpBlocker([], "2024")).toBe("noClass");
    expect(levelUpBlocker([{ rules: "2024" }, { rules: "2024" }], "2024")).toBe("multiclass");
    expect(levelUpBlocker([{ rules: "2014" }], "2024")).toBe("rules");
    expect(levelUpBlocker([{ rules: "2024" }], "2014")).toBe("rules");
  });
});
