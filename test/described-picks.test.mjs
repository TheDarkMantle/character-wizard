import { describe, expect, it } from "vitest";
import { describedPick, FEAT_PICK_ADVANCEMENT_ID, featPickAdvancement, pickOptions } from "../scripts/content/described-picks.mjs";

describe("describedPick", () => {
  it("reads each of the four feats' wording", () => {
    expect(describedPick("Studying occult lore, you learn one Eldritch Invocation option of your choice from the warlock class."))
      .toEqual({ subtype: "eldritchInvocation", count: 1, className: "warlock" });
    expect(describedPick("You learn two maneuvers of your choice from among those available to the Battle Master archetype in the fighter class."))
      .toEqual({ subtype: "maneuver", count: 2, className: "fighter" });
    expect(describedPick("<p>You learn two Metamagic options of your choice from the sorcerer class.</p>"))
      .toEqual({ subtype: "metamagic", count: 2, className: "sorcerer" });
    expect(describedPick("As a result, you learn one Fighting Style option of your choice from the fighter class."))
      .toMatchObject({ subtype: "fightingStyle", count: 1 });
  });

  it("ignores text that grants no pick", () => {
    expect(describedPick("You can use your Metamagic on a cantrip.")).toBeNull();
    expect(describedPick("")).toBeNull();
  });
});

describe("featPickAdvancement", () => {
  const input = { type: "feat", featType: "feat", hasChoice: false,
    description: "you learn one Eldritch Invocation option of your choice from the warlock class" };

  it("adds a choice to a feat that has none", () => {
    expect(featPickAdvancement(input)).toMatchObject({ _id: FEAT_PICK_ADVANCEMENT_ID, type: "ItemChoice",
      configuration: { choices: { 0: { count: 1 } }, restriction: { subtype: "eldritchInvocation" } } });
    expect(FEAT_PICK_ADVANCEMENT_ID).toHaveLength(16);
  });

  it("leaves a feat with its own choice, and class features, alone", () => {
    expect(featPickAdvancement({ ...input, hasChoice: true })).toBeNull();
    expect(featPickAdvancement({ ...input, featType: "class" })).toBeNull();
  });
});

describe("pickOptions", () => {
  const feat = (name, featSubtype, extra = {}) => ({ name, featSubtype, prerequisites: { level: 0, items: [] }, ...extra });
  const feats = [
    feat("Eldritch Invocations", "eldritchInvocation"),
    feat("Additional Fighting Style", "fightingStyle"),
    feat("Eldritch Invocations: Devil's Sight", "eldritchInvocation", { prerequisites: { level: 2, items: [] } }),
    feat("Eldritch Invocations: Lifedrinker", "eldritchInvocation", { prerequisites: { level: 12, items: ["pact-of-the-blade"] } }),
    feat("Fighting Style: Dueling", "fightingStyle"),
    feat("Additional Fighting Style: Dueling", "fightingStyle"),
    feat("Blessed Warrior", "fightingStyle", { requirement: "Paladin" }),
    feat("Metamagic: Subtle Spell", "")
  ];

  it("offers only options without a prerequisite to someone outside the class", () => {
    const options = pickOptions(feats, { subtype: "eldritchInvocation", className: "warlock", level: 20 });
    expect(options.map(o => o.name)).toEqual(["Eldritch Invocations: Devil's Sight"]);
  });

  it("lets a warlock take what they qualify for", () => {
    const options = pickOptions(feats, { subtype: "eldritchInvocation", className: "warlock", hasClass: true, level: 12,
      held: new Set(["pact-of-the-blade"]) });
    expect(options).toHaveLength(2);
  });

  it("ignores the level an import puts on fighting styles", () => {
    const styles = [feat("Fighting Style: Archery", "fightingStyle", { prerequisites: { level: 10, items: [] } })];
    expect(pickOptions(styles, { subtype: "fightingStyle", className: "fighter", level: 1 })).toHaveLength(1);
  });

  it("lists a name once, without another class's options", () => {
    const options = pickOptions(feats, { subtype: "fightingStyle", className: "fighter", hasClass: true, classNames: ["Fighter", "Paladin"] });
    expect(options).toHaveLength(1);
  });

  it("finds metamagic options by name when they aren't typed, and skips ones already had", () => {
    expect(pickOptions(feats, { subtype: "metamagic" })).toHaveLength(1);
    expect(pickOptions(feats, { subtype: "metamagic", owned: new Set(["subtle spell"]) })).toHaveLength(0);
  });
});
