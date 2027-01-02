import { describe, expect, it } from "vitest";
import { describedEquipment } from "../scripts/equipment/described-equipment.mjs";
import { planEquipment } from "../scripts/equipment/starting.mjs";

const gear = ["Light Crossbow", "Crossbow Bolts", "Crossbow Bolt Case", "Studded Leather Armor", "Scale Mail",
  "Thieves' Tools", "Dungeoneer's Pack", "Chain Mail", "Leather Armor", "Longbow", "Arrows", "Shield"]
  .map(name => ({ name, uuid: name }));

const lines = ["any two simple weapons of your choice", "a light crossbow and 20 bolts",
  "your choice of studded leather armor or scale mail", "thieves\u2019 tools and a dungeoneer\u2019s pack"];

describe("describedEquipment", () => {
  it("builds the choices and grants from a described list", () => {
    const { entries, unread } = describedEquipment(lines, gear);
    expect(unread).toEqual([]);
    const open = planEquipment({ entries, modern: false });
    expect(open.decisions).toHaveLength(1);
    const armor = open.decisions[0].options.find(o => o.key === "Scale Mail");
    const plan = planEquipment({ entries, modern: false, state: { or: { [open.decisions[0].id]: armor.id } } });
    expect(plan.grants[0]).toMatchObject({ type: "pick", category: "weapon", key: "sim", need: 2 });
    expect(plan.grants.slice(1).map(g => [g.uuid, g.count, g.counted])).toEqual([
      ["Light Crossbow", 1, false], ["Crossbow Bolts", 20, true], ["Scale Mail", 1, false],
      ["Thieves' Tools", 1, false], ["Dungeoneer's Pack", 1, false]
    ]);
  });

  it("reads lettered options that hold several items", () => {
    const { entries } = describedEquipment(["(a) chain mail or (b) leather armor, longbow, and 20 arrows"], gear);
    const [decision] = planEquipment({ entries, modern: false }).decisions;
    expect(decision.options.map(o => o.type)).toEqual(["linked", "AND"]);
    expect(decision.options[1].children).toHaveLength(3);
  });

  it("reads a kind of martial weapon", () => {
    const { entries } = describedEquipment(["a martial melee weapon and a shield"], gear);
    expect(entries[0]).toMatchObject({ type: "weapon", key: "martialM", count: 1 });
  });

  it("leaves a line unread when any part of it isn't understood", () => {
    const odd = ["a light crossbow and a lucky charm", "a longbow, a shield, or chain mail", "chain mail (if proficient)"];
    expect(describedEquipment(odd, gear)).toEqual({ entries: [], unread: odd });
  });
});
