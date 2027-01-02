/**
 * Pure: Artificer infusions, which an import gives as items with nothing on the class that asks for them.
 *
 * How many are known comes from the class's level table; without access to it, from the feature's text. The options are
 * whatever the world's compendiums and items hold of that kind.
 */
import { optionName } from "./described-picks.mjs";

export const INFUSION_SUBTYPE = "artificerInfusion";

/** The column of the class table that says how many infusions are known. */
export const INFUSIONS_COLUMN = /^infusions known$/i;

const NUMBERS = { two: 2, three: 3, four: 4, five: 5, six: 6 };

/** The number in "pick four artificer infusions to learn", or 0 for any other text. */
export function describedInfusions(html) {
  const text = String(html ?? "").replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").replace(/\s+/g, " ");
  const match = text.match(/\bpick (two|three|four|five|six) artificer infusions to learn\b/i);
  return match ? NUMBERS[match[1].toLowerCase()] : 0;
}

/**
 * The infusions a character can learn now: their level allows it and they don't know it, one of each name.
 * @param {object[]} feats    Catalog feat entries.
 * @param {object} input
 * @param {number} input.level       Artificer level.
 * @param {Set<string>} input.owned  Lowercase option names already known.
 */
export function infusionOptions(feats, { level, owned = new Set() }) {
  const seen = new Set(owned);
  return feats
    .filter(f => (f.featSubtype === INFUSION_SUBTYPE) && !/^artificer infusions$/i.test(f.name.trim())
      && ((f.prerequisites?.level ?? 0) <= level))
    .sort((a, b) => optionName(a.name).localeCompare(optionName(b.name)))
    .filter(f => {
      const key = optionName(f.name).toLowerCase();
      if ( seen.has(key) ) return false;
      seen.add(key);
      return true;
    });
}
