import { describe, expect, it } from "vitest";
import { tableFigure } from "../scripts/spells/class-table.mjs";

// A made-up table in the shape class pages use.
const table = `<table><thead><tr><th><p>Level</p></th><th><p>Features</p></th><th><p>Cantrips Known</p></th></tr></thead>
  <tbody><tr><td><p>1st</p></td><td>Alpha</td><td><p>2</p></td></tr><tr><td><p>4th</p></td><td>Beta</td><td><p>5</p></td></tr></tbody></table>`;

describe("tableFigure", () => {
  it("reads the column for a level", () => {
    expect(tableFigure(table, 1)).toBe(2);
    expect(tableFigure(table, 4)).toBe(5);
  });

  it("returns 0 without the level, the column or a table", () => {
    expect(tableFigure(table, 9)).toBe(0);
    expect(tableFigure("<table><tr><th>Level</th><th>Features</th></tr></table>", 1)).toBe(0);
    expect(tableFigure("<p>Level 1</p>", 1)).toBe(0);
    expect(tableFigure("", 1)).toBe(0);
  });

  it("looks past an earlier table that lacks the column", () => {
    expect(tableFigure(`<table><tr><th>Level</th><th>Gold</th></tr></table>${table}`, 1)).toBe(2);
  });
});
