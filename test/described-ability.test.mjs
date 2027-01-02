import { describe, expect, it } from "vitest";
import { describedAbilities, featAbilityAdvancement } from "../scripts/content/described-ability.mjs";

const feat = description => ({ type: "feat", featType: "feat", description, hasIncrease: false });

describe("describedAbilities", () => {
  it("reads one or several abilities", () => {
    expect(describedAbilities("<li>Increase your Strength or Dexterity by 1, to a maximum of 20.</li>")).toEqual(["str", "dex"]);
    expect(describedAbilities("Increase your Intelligence, Wisdom, or Charisma score by 1.")).toEqual(["int", "wis", "cha"]);
    expect(describedAbilities("Increase your Constitution score by 1.")).toEqual(["con"]);
  });

  it("ignores other wording", () => {
    expect(describedAbilities("Increase one ability score of your choice by 1.")).toEqual([]);
    expect(describedAbilities("Increase your Strength by 2.")).toEqual([]);
  });
});

describe("featAbilityAdvancement", () => {
  it("asks for one of the named abilities", () => {
    const { configuration } = featAbilityAdvancement(feat("Increase your Strength or Constitution by 1."));
    expect(configuration).toMatchObject({ points: 1, cap: 1, fixed: {}, locked: ["dex", "int", "wis", "cha"] });
  });

  it("raises a single ability outright", () => {
    expect(featAbilityAdvancement(feat("Increase your Dexterity by 1.")).configuration)
      .toMatchObject({ points: 0, fixed: { dex: 1 } });
  });

  it("leaves a feat with its own increase, and class features, alone", () => {
    const text = "Increase your Dexterity by 1.";
    expect(featAbilityAdvancement({ ...feat(text), hasIncrease: true })).toBeNull();
    expect(featAbilityAdvancement({ ...feat(text), featType: "class" })).toBeNull();
  });
});
