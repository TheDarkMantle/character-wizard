import { describe, expect, it } from "vitest";
import { isStrayStyleCantrips } from "../scripts/content/style-cantrips.mjs";

describe("isStrayStyleCantrips", () => {
  it("skips the pick when a style on offer asks for the cantrips itself", () => {
    expect(isStrayStyleCantrips({ name: "Fighting Style", optionsAskToo: true })).toBe(true);
  });

  it("skips it on the Tasha's announcement feature", () => {
    expect(isStrayStyleCantrips({ name: "Fighting Style Options", optionsAskToo: false })).toBe(true);
  });

  it("keeps it on a style that grants cantrips", () => {
    expect(isStrayStyleCantrips({ name: "Druidic Warrior", optionsAskToo: false })).toBe(false);
  });
});
