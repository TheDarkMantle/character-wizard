import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/** How many elements sit at the top level of a template. */
function rootElements(source) {
  const html = source.replace(/\{\{![\s\S]*?\}\}/g, "").replace(/\{\{[\s\S]*?\}\}\}?/g, "").replace(/<!--[\s\S]*?-->/g, "");
  const empty = new Set(["area", "br", "col", "hr", "img", "input", "link", "meta", "source", "track", "wbr"]);
  let depth = 0;
  let roots = 0;
  for ( const [, close, name, selfClosed] of html.matchAll(/<(\/?)([a-z][a-z0-9-]*)\b[^>]*?(\/?)>/gi) ) {
    if ( close ) { depth--; continue; }
    if ( depth === 0 ) roots++;
    if ( !selfClosed && !empty.has(name.toLowerCase()) ) depth++;
  }
  return roots;
}

// Foundry refuses to render a template part that isn't exactly one element. Partials in templates/shared are exempt.
describe("template parts", () => {
  for ( const folder of ["wizard", "settings", "level-up", "spells"] ) {
    for ( const file of readdirSync(join("templates", folder)) ) {
      it(`${folder}/${file} is a single element`, () => {
        expect(rootElements(readFileSync(join("templates", folder, file), "utf8"))).toBe(1);
      });
    }
  }
});
