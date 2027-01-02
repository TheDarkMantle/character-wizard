import { describe, expect, it } from "vitest";
import { tableFigure } from "../scripts/spells/class-table.mjs";
import { describedInfusions, infusionOptions, INFUSIONS_COLUMN } from "../scripts/content/infusions.mjs";

const feat = (name, level = 0, featSubtype = "artificerInfusion") => ({ name, featSubtype, prerequisites: { level, items: [] } });

describe("describedInfusions", () => {
  it("reads the number of infusions first learned", () => {
    expect(describedInfusions("<p>When you gain this feature, pick four artificer infusions to learn.</p>")).toBe(4);
    expect(describedInfusions("<p>You can replace one of the artificer infusions you learned.</p>")).toBe(0);
  });
});

describe("infusionOptions", () => {
  const feats = [feat("Infusion: Enhanced Defense", 1), feat("Infusion: Boots of the Winding Path", 6),
    feat("Artificer Infusions"), feat("Metamagic: Quickened", 0, "metamagic"), feat("Infusion: Enhanced Weapon")];

  it("offers what the level allows and the character doesn't know", () => {
    expect(infusionOptions(feats, { level: 5 }).map(f => f.name))
      .toEqual(["Infusion: Enhanced Defense", "Infusion: Enhanced Weapon"]);
    expect(infusionOptions(feats, { level: 6, owned: new Set(["enhanced weapon"]) }).map(f => f.name))
      .toEqual(["Infusion: Boots of the Winding Path", "Infusion: Enhanced Defense"]);
  });
});

describe("the Infusions Known column", () => {
  it("is read under a two-row table heading", () => {
    const row = cells => `<tr>${cells.map(c => `<td><p>${c}</p></td>`).join("")}</tr>`;
    const html = `<table>${row(["Spell Slots"])}${row(["Level", "Class Features", "Infusions Known"])}`
      + `${row(["1st", "Spellcasting", "—"])}${row(["2nd", "Infuse Item", "4"])}${row(["6th", "Tool Expertise", "6"])}</table>`;
    expect([1, 2, 6].map(level => tableFigure(html, level, INFUSIONS_COLUMN))).toEqual([0, 4, 6]);
  });
});
