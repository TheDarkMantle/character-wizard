import { describe, expect, it } from "vitest";
import {
  expandedSpellNames, grantedSpellList, greyHeld, heldNames, highestSpellLevel, offerUnlisted, planSpells, spellKey, spellsBetween, spellsNamed, planLevelSpells, spellListFor, swapAllowance, coveredBySpellsStep, describedCantrips, highestSlotLevel, thirdCasterCantrips } from "../scripts/spells/plan.mjs";

describe("planSpells", () => {
  it("gives a known caster its known spells", () => {
    expect(planSpells({ identifier: "bard", cantrips: 2, known: 4, maxLevel: 1 }))
      .toEqual({ mode: "known", cantrips: 2, spells: 4, prepared: 0 });
  });

  it("gives a prepared caster its prepared spells", () => {
    expect(planSpells({ identifier: "cleric", cantrips: 3, prepared: 4, maxLevel: 1 }))
      .toEqual({ mode: "prepared", cantrips: 3, spells: 4, prepared: 0 });
  });

  it("fills a wizard's spellbook and prepares from it", () => {
    expect(planSpells({ identifier: "wizard", cantrips: 3, prepared: 4, maxLevel: 1 }))
      .toEqual({ mode: "spellbook", cantrips: 3, spells: 6, prepared: 4 });
    expect(planSpells({ identifier: "wizard", level: 3, cantrips: 3, prepared: 5, maxLevel: 2 }).spells).toBe(10);
  });

  it("never prepares more than the spellbook holds", () => {
    expect(planSpells({ identifier: "wizard", prepared: 9, maxLevel: 1 }).prepared).toBe(6);
  });

  it("leaves leveled spells out until there are slots for them", () => {
    expect(planSpells({ identifier: "ranger", cantrips: 0, prepared: 2, maxLevel: 0 }))
      .toEqual({ mode: "none", cantrips: 0, spells: 0, prepared: 0 });
    expect(planSpells({ identifier: "wizard", cantrips: 3, maxLevel: 0 }).spells).toBe(0);
  });

  it("is empty for a class with nothing to pick", () => {
    expect(planSpells({ identifier: "fighter" })).toEqual({ mode: "none", cantrips: 0, spells: 0, prepared: 0 });
  });
});

describe("highestSpellLevel", () => {
  it("finds the top level that has slots", () => {
    expect(highestSpellLevel({ 1: 2, 2: 0 })).toBe(1);
    expect(highestSpellLevel({ 1: 4, 2: 3, 3: 2 })).toBe(3);
  });
  it("counts a warlock's pact slots", () => {
    expect(highestSpellLevel({}, 1)).toBe(1);
  });
  it("is zero with no slots", () => {
    expect(highestSpellLevel({ 1: 0 })).toBe(0);
  });
});

describe("spellsBetween", () => {
  const spells = [
    { name: "Shield", system: { level: 1 } },
    { name: "Light", system: { level: 0 } },
    { name: "Fireball", system: { level: 3 } },
    { name: "Burning Hands", system: { level: 1 } }
  ];
  it("keeps a level range, sorted by level then name", () => {
    expect(spellsBetween(spells, 1, 2).map(s => s.name)).toEqual(["Burning Hands", "Shield"]);
    expect(spellsBetween(spells, 0, 0).map(s => s.name)).toEqual(["Light"]);
  });
});

describe("held spells", () => {
  it("greys out a spell the character already has, ignoring case", () => {
    const held = heldNames([{ name: "Prestidigitation" }]);
    const options = [{ label: "prestidigitation" }, { label: "Light" }];
    expect(greyHeld(options, held)).toEqual([{ label: "prestidigitation", disabled: true }, { label: "Light" }]);
  });
});

describe("offerUnlisted", () => {
  it("offers world spells that no list contains", () => {
    expect(offerUnlisted(true, 0)).toBe(true);
    expect(offerUnlisted(true, 2)).toBe(false);
    expect(offerUnlisted(false, 0)).toBe(false);
  });
});

describe("expandedSpellNames", () => {
  const goo = '<table><thead><tr><th>Spell Level</th><th>Spells</th></tr></thead><tbody>'
    + '<tr><td><p>1st</p></td><td><p><span>dissonant whispers</span>, <span>Tasha\u2019s hideous laughter</span></p></td></tr>'
    + '<tr><td><p>2nd</p></td><td><p>detect thoughts, phantasmal force</p></td></tr>'
    + '<tr><td>5th</td><td>dominate person, telekinesis</td></tr></tbody></table>';

  it("reads the spells from a patron's table", () => {
    expect(expandedSpellNames(goo)).toEqual([
      "dissonant whispers", "tasha's hideous laughter", "detect thoughts", "phantasmal force", "dominate person", "telekinesis"
    ]);
  });

  it("ignores header rows and tables that aren't spell lists", () => {
    expect(expandedSpellNames("<table><tr><th>Level</th><th>Spells</th></tr><tr><td>Warlock</td><td>Hex</td></tr></table>")).toEqual([]);
    expect(expandedSpellNames("<p>No table</p>")).toEqual([]);
  });

  it("finds spells by name regardless of case and apostrophes", () => {
    const spells = [{ name: "Tasha\u2019s Hideous Laughter" }, { name: "Dissonant Whispers" }, { name: "Fireball" }];
    expect(spellsNamed(spells, ["dissonant whispers", "tasha's hideous laughter"]).map(s => s.name))
      .toEqual(["Tasha\u2019s Hideous Laughter", "Dissonant Whispers"]);
    expect(spellKey("  Evard\u2019s   Black Tentacles ")).toBe("evard's black tentacles");
  });

  it("reads spells linked with @UUID, as the system's own patrons do", () => {
    const fiend = "<table><thead><tr><td><strong>Spell Level</strong></td><td><strong>Spells</strong></td></tr></thead><tbody>"
      + "<tr><td>1st</td><td>@UUID[Compendium.dnd5e.spells.Item.5SuJewoa1CRWaj1F]{Burning Hands}, @UUID[Compendium.dnd5e.spells.Item.arzCrMRgcNiQuh43]{Command}</td></tr>"
      + "<tr><td>2nd</td><td>@UUID[Compendium.dnd5e.spells.Item.zwGsAv6kmwzYGhh3]{Blindness/Deafness}, @UUID[Compendium.dnd5e.spells.Item.7u2obDvuvtZBkTfq]{Scorching Ray}</td></tr>"
      + "</tbody></table>";
    expect(expandedSpellNames(fiend)).toEqual(["burning hands", "command", "blindness/deafness", "scorching ray"]);
  });

  it("picks the copy that fits, not the first one with that name", () => {
    const spells = [{ name: "Dissonant Whispers", rules: "2024" }, { name: "Dissonant Whispers", rules: "2014" }];
    expect(spellsNamed(spells, ["dissonant whispers"], s => s.rules === "2014")).toEqual([spells[1]]);
  });
});

describe("grantedSpellList", () => {
  const lists = ["class:cleric", "class:druid", "class:wizard"];
  it("reads the list a background names for a generic feat", () => {
    const html = "<p><strong>Feat:</strong> @UUID[Compendium.dnd5e.feats24.Item.phbftMagicInitia]{Magic Initiate} (Cleric)</p>";
    expect(grantedSpellList(html, "Magic Initiate", lists)).toBe("class:cleric");
    expect(grantedSpellList("<p>Feat: Magic Initiate (Wizard)</p>", "Magic Initiate", lists)).toBe("class:wizard");
  });
  it("is null when no list is named or the list isn't allowed", () => {
    expect(grantedSpellList("<p>Feat: Magic Initiate</p>", "Magic Initiate", lists)).toBeNull();
    expect(grantedSpellList("<p>Feat: Magic Initiate (Bard)</p>", "Magic Initiate", lists)).toBeNull();
    expect(grantedSpellList(undefined, "Magic Initiate", lists)).toBeNull();
  });
});

describe("planLevelSpells", () => {
  const have = { cantrips: 2, prepared: 4 };

  it("asks only for what the new level adds", () => {
    expect(planLevelSpells({ identifier: "bard", cantrips: 2, prepared: 5, maxLevel: 1, have }))
      .toEqual({ cantrips: 0, spells: 1, book: 0, prepare: 0 });
    expect(planLevelSpells({ identifier: "cleric", cantrips: 4, prepared: 7, maxLevel: 2, have: { cantrips: 3, prepared: 6 } }))
      .toEqual({ cantrips: 1, spells: 1, book: 0, prepare: 0 });
  });

  it("gives a Wizard two book spells and the extra preparations", () => {
    expect(planLevelSpells({ identifier: "wizard", cantrips: 3, prepared: 5, maxLevel: 1, have: { cantrips: 3, prepared: 4 } }))
      .toEqual({ cantrips: 0, spells: 0, book: 2, prepare: 1 });
  });

  it("never goes negative, and picks no levelled spells without slots", () => {
    expect(planLevelSpells({ identifier: "bard", cantrips: 1, prepared: 2, maxLevel: 1, have }).spells).toBe(0);
    expect(planLevelSpells({ identifier: "ranger", cantrips: 0, prepared: 2, maxLevel: 0, have }))
      .toEqual({ cantrips: 0, spells: 0, book: 0, prepare: 0 });
  });
});

describe("spellListFor", () => {
  it("gives the Eldritch Knight and Arcane Trickster the wizard list", () => {
    expect(spellListFor("fighter", "eldritch-knight")).toBe("wizard");
    expect(spellListFor("rogue", "arcane-trickster")).toBe("wizard");
  });

  it("otherwise uses the class's own list", () => {
    expect(spellListFor("cleric", "life-domain")).toBe("cleric");
    expect(spellListFor("bard")).toBe("bard");
  });
});

describe("swapAllowance", () => {
  it("lets the classes that change spells only on level-up swap one of each", () => {
    for ( const id of ["bard", "sorcerer", "warlock"] ) expect(swapAllowance(id)).toEqual({ cantrips: 1, spells: 1 });
    expect(swapAllowance("fighter", "eldritch-knight")).toEqual({ cantrips: 1, spells: 1 });
  });

  it("leaves long-rest casters to the sheet", () => {
    for ( const id of ["cleric", "druid", "wizard", "paladin", "ranger"] ) expect(swapAllowance(id)).toEqual({ cantrips: 0, spells: 0 });
  });
});

describe("2014 rules", () => {
  it("lets known casters swap a spell but not a cantrip, the Ranger included", () => {
    for ( const id of ["bard", "sorcerer", "warlock", "ranger"] ) {
      expect(swapAllowance(id, undefined, "2014")).toEqual({ cantrips: 0, spells: 1 });
    }
    expect(swapAllowance("cleric", "life-domain", "2014")).toEqual({ cantrips: 0, spells: 0 });
  });

  it("gives a third caster its cantrips when the import has no figure", () => {
    expect(thirdCasterCantrips("eldritch-knight", 3)).toBe(2);
    expect(thirdCasterCantrips("eldritch-knight", 10)).toBe(3);
    expect(thirdCasterCantrips("eldritch-knight", 2)).toBe(0);
    expect(thirdCasterCantrips("champion", 5)).toBe(0);
  });
});

describe("single-level casters", () => {
  it("reads the slot level of a casting the system calls by its own name", () => {
    expect(highestSlotLevel({ spell1: { max: 0 }, apothecary: { max: 2, level: 2 } })).toBe(2);
    expect(highestSlotLevel({ spell1: { max: 4 }, spell2: { max: 2 }, pact: { max: 0, level: 5 } })).toBe(2);
    expect(highestSlotLevel({})).toBe(0);
  });

  it("reads the cantrips a class's feature text states", () => {
    const text = "<p><strong>Cantrips.</strong> You know three cantrips of your choice from the apothecary spell list.</p>";
    expect(describedCantrips(text, "apothecary")).toBe(3);
    expect(describedCantrips(text, "wizard")).toBe(0);
    expect(describedCantrips("You know some spells.", "apothecary")).toBe(0);
  });
});

describe("coveredBySpellsStep", () => {
  it("leaves the class's own list to the spells step", () => {
    expect(coveredBySpellsStep(new Set(["class:wizard"]), "wizard")).toBe(true);
    expect(coveredBySpellsStep([], "cleric")).toBe(true);
  });

  it("asks for a pick from another class's list", () => {
    expect(coveredBySpellsStep(new Set(["class:wizard"]), "apothecary")).toBe(false);
    expect(coveredBySpellsStep(["class:druid"], "cleric")).toBe(false);
  });
});
