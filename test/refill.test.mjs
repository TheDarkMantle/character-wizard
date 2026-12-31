import { describe, expect, it } from "vitest";
import { slotValues } from "../scripts/spells/refill.mjs";

describe("slotValues", () => {
  it("gives a new character every slot", () => {
    expect(slotValues({ spell1: { max: 2 }, spell2: { max: 0 }, pact: { max: 1 } }))
      .toEqual({ "system.spells.spell1.value": 2, "system.spells.pact.value": 1 });
  });

  it("adds only the gained slots at level-up, keeping spent ones spent", () => {
    const before = { spell1: { value: 0, max: 2 }, spell2: { value: 0, max: 0 } };
    expect(slotValues({ spell1: { max: 3 }, spell2: { max: 2 } }, before))
      .toEqual({ "system.spells.spell1.value": 1, "system.spells.spell2.value": 2 });
  });

  it("never exceeds the maximum", () => {
    expect(slotValues({ pact: { max: 2 } }, { pact: { value: 5, max: 2 } })).toEqual({ "system.spells.pact.value": 2 });
  });
});
