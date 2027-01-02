/**
 * Pure: starting equipment choices read from a class' described list, for a class whose data has none.
 *
 * The result has the shape of `system.startingEquipment`, so the equipment step treats it like any other class. A line
 * is only used when every part of it is understood and every item is found by name; anything else is returned in
 * `unread` and stays a reminder for the player.
 */
import { normalizeName } from "./packs.mjs";

const NUMBERS = { a: 1, an: 1, any: 1, one: 1, two: 2, three: 3, four: 4, five: 5, ten: 10, twenty: 20 };

const WEAPON = /^(simple|martial)(?:\s+(melee|ranged))?\s+weapons?$/;

/** An item name compared word for word, whatever the order, plurals or punctuation. */
const wordKey = name => normalizeName(name).split(" ").sort().join(" ");

/** The names an item may be stored under, best first. */
function namesFor(text) {
  const names = [text];
  if ( /^(bolt|arrow)s?$/.test(text) ) names.unshift(text.startsWith("bolt") ? "crossbow bolts" : "arrows");
  if ( / armor$/.test(text) ) names.push(text.replace(/ armor$/, ""));
  return names;
}

/** One thing: "two simple weapons", "20 bolts", "a light crossbow". Null when it isn't understood. */
function readPart(part, items) {
  // "any two simple weapons": the number that follows "any" is the count.
  let text = part.replace(/\s+of your choice$/, "").replace(/^any\s+(?=(?:\d+|one|two|three|four|five)\s)/, "").trim();
  let count = null;
  const lead = text.match(/^(\d+|a|an|any|one|two|three|four|five|ten|twenty)\s+(.*)$/);
  if ( lead ) {
    count = NUMBERS[lead[1]] ?? Number(lead[1]);
    text = lead[2].replace(/^(a|an)\s+/, "");
  }
  const weapon = text.match(WEAPON);
  if ( weapon ) {
    const [, kind, reach] = weapon;
    const base = kind === "simple" ? "simple" : "martial";
    const key = reach ? `${base}${reach === "melee" ? "M" : "R"}` : base.slice(0, 3);
    return { type: "weapon", key, count: count ?? 1 };
  }
  for ( const name of namesFor(text) ) {
    const uuid = items.get(wordKey(name));
    // An article isn't a count: "a dungeoneer's pack" keeps the item's own quantity.
    if ( uuid ) return { type: "linked", key: uuid, count: (count > 1) ? count : null };
  }
  return null;
}

/** One list line as a list of options, each a list of parts. Null when any of it isn't understood. */
function readLine(line, items) {
  let text = line.toLowerCase().replace(/\u2019/g, "'").replace(/[.;]\s*$/, "").trim();
  if ( /proficien/.test(text) ) return null;
  text = text.replace(/^your choice of\s+/, "");

  let options;
  if ( /\([a-d]\)/.test(text) ) options = text.split(/\s*(?:,\s*)?(?:or\s+)?\([a-d]\)\s*/).filter(Boolean);
  else if ( / or /.test(text) ) {
    // "a greataxe, greatsword, or maul" can't be told from a list of things, so it isn't guessed.
    if ( text.includes(",") ) return null;
    options = text.split(/\s+or\s+/);
  } else options = [text];

  const result = [];
  for ( const option of options ) {
    const parts = option.split(/\s*,\s*(?:and\s+)?|\s+and\s+/).filter(Boolean).map(p => readPart(p, items));
    if ( !parts.length || parts.includes(null) ) return null;
    result.push(parts);
  }
  return result;
}

/**
 * @param {string[]} lines                           The described list, one entry per line.
 * @param {{ name: string, uuid: string, rank?: number }[]} gear  Ordinary items; lower `rank` is preferred.
 * @returns {{ entries: object[], unread: string[] }}
 */
export function describedEquipment(lines, gear) {
  const items = new Map();
  for ( const item of [...gear].sort((a, b) => (a.rank ?? 0) - (b.rank ?? 0)) ) {
    const key = wordKey(item.name);
    if ( !items.has(key) ) items.set(key, item.uuid);
  }

  const entries = [];
  const unread = [];
  const add = (fields, group) => {
    const entry = { _id: `charwiz-text-${entries.length}`, group, sort: entries.length, requiresProficiency: false,
      count: null, ...fields };
    entries.push(entry);
    return entry._id;
  };

  for ( const line of lines ) {
    const options = readLine(line, items);
    if ( !options ) {
      unread.push(line);
      continue;
    }
    const group = options.length > 1 ? add({ type: "OR" }, "") : "";
    for ( const parts of options ) {
      const parent = (group && parts.length > 1) ? add({ type: "AND" }, group) : group;
      for ( const part of parts ) add(part, parent);
    }
  }
  return { entries, unread };
}
