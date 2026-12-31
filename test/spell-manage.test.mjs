import { describe, expect, it } from "vitest";
import { spellProgress, spellRows, toggleSpell } from "../scripts/spells/manage.mjs";

const option = (value, level, extra = {}) => ({ value, label: value, level, ...extra });
const cantrips = { key: "c", title: "Cantrips", count: 1, spell: { role: "cantrips" },
  current: [option("Light", 0)], options: [option("Guidance", 0), option("light-copy", 0, { label: "Light", disabled: true })] };
const spells = { key: "s", title: "Prepared", count: 2, spell: { role: "spells" },
  options: [option("Sleep", 1), option("Bane", 1), option("Aid", 2), option("Misty Step", 2, { disabled: true })] };

describe("spellRows", () => {
  it("groups by level and sorts by name", () => {
    const groups = spellRows([spells, cantrips]);
    expect(groups.map(g => g.level)).toEqual([0, 1, 2]);
    expect(groups[1].rows.map(r => r.name)).toEqual(["Bane", "Sleep"]);
  });

  it("shows the character's own spells ticked and fixed, once", () => {
    const [level0] = spellRows([cantrips]);
    expect(level0.rows.map(r => r.name)).toEqual(["Guidance", "Light"]);
    expect(level0.rows[1].marks[0]).toMatchObject({ checked: true, locked: true, disabled: true });
  });

  it("disables the rest once a multiple pick is full, and marks spells known from elsewhere", () => {
    const groups = spellRows([spells], { s: ["Sleep", "Aid"] });
    const rows = Object.fromEntries(groups.flatMap(g => g.rows).map(r => [r.name, r]));
    expect(rows.Bane.marks[0].disabled).toBe(true);
    expect(rows.Sleep.marks[0]).toMatchObject({ checked: true, disabled: false });
    expect(rows["Misty Step"].known).toBe(true);
  });

  it("gives a spellbook spell two marks", () => {
    const book = { key: "b", count: 2, spell: { role: "book" }, options: [option("Shield", 1)] };
    const prepared = { key: "p", count: 1, spell: { role: "prepared" }, options: [option("Shield", 1)] };
    const [level1] = spellRows([book, prepared], { b: ["Shield"] });
    expect(level1.rows[0].marks.map(m => [m.role, m.checked])).toEqual([["book", true], ["prepared", false]]);
  });
});

describe("spellProgress", () => {
  it("counts picks and names them", () => {
    expect(spellProgress([spells], { s: ["Sleep"] })[0]).toMatchObject({ picked: 1, count: 2, names: ["Sleep"], complete: false });
  });
});

describe("swapping", () => {
  const old = [option("Bane", 1), option("Sleep", 1)];
  const slot = { key: "s", title: "Prepared", count: 3, swaps: 1, current: old, spell: { role: "spells" },
    options: [...old, option("Aid", 1), option("Jump", 1)] };

  it("allows one old spell to be unticked and no second", () => {
    let chosen = toggleSpell(slot, { s: ["Bane", "Sleep"] }, "Bane");
    expect(chosen).toEqual(["Sleep"]);
    chosen = toggleSpell(slot, { s: chosen }, "Sleep");
    expect(chosen).toEqual(["Sleep"]);
  });

  it("lets the unticked spell be ticked again", () => {
    expect(toggleSpell(slot, { s: ["Sleep"] }, "Bane")).toEqual(["Sleep", "Bane"]);
  });

  it("locks the other old spells once one is removed", () => {
    const rows = spellRows([slot], { s: ["Sleep"] })[0].rows;
    const mark = name => rows.find(r => r.name === name).marks[0];
    expect(mark("Sleep")).toMatchObject({ checked: true, disabled: true });
    expect(mark("Bane")).toMatchObject({ checked: false, disabled: false });
  });

  it("counts the whole total and what was removed", () => {
    expect(spellProgress([slot], { s: ["Sleep", "Aid"] })[0]).toMatchObject({ picked: 2, count: 3, removed: 1, swaps: 1 });
  });

  it("counts fixed spells in the total where nothing can be swapped", () => {
    const cleric = { key: "c", count: 1, current: old, spell: { role: "spells" }, options: [option("Aid", 1)] };
    expect(spellProgress([cleric], {})[0]).toMatchObject({ picked: 2, count: 3, removed: 2, swaps: 0 });
  });
});
