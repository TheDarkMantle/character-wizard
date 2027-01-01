/**
 * Pure helpers for a feat whose text says you learn some class options ("you learn one Eldritch Invocation option of your
 * choice from the warlock class") but whose data has no choice. The D&D Beyond imports of Eldritch Adept, Fighting
 * Initiate, Martial Adept and Metamagic Adept are like this.
 *
 * Only the wording is read here. The options themselves are whatever the world's compendiums and items hold of that
 * kind, so another book's invocations or fighting styles are offered too.
 */

/** The id of the added advancement, the same on every rebuild so a selection keeps its place. */
export const FEAT_PICK_ADVANCEMENT_ID = "cwFeatOptions001";

const BASE_INVOCATION_LEVEL = 2;

const NUMBERS = { a: 1, an: 1, one: 1, two: 2, three: 3, four: 4 };
const KINDS = [
  { words: "eldritch invocations?", subtype: "eldritchInvocation" },
  { words: "metamagic", subtype: "metamagic" },
  { words: "maneuvers?", subtype: "maneuver" },
  { words: "fighting styles?", subtype: "fightingStyle" }
];

function plain(html) {
  return String(html ?? "")
    .replace(/<section class="secret">[\s\S]*?<\/section>/gi, " ")
    .replace(/<[^>]+>/g, " ").replace(/&amp;/g, "&").replace(/&nbsp;/g, " ").replace(/\s+/g, " ");
}

/**
 * What a feat's text says you learn.
 * @param {string} html
 * @returns {{ subtype: string, count: number, className: string }|null}  `className` is the class the options are from
 *   ("warlock"), or "".
 */
export function describedPick(html) {
  const text = plain(html);
  for ( const { words, subtype } of KINDS ) {
    const match = text.match(new RegExp(`\\blearn\\s+(a|an|one|two|three|four)\\s+(?:${words})(?:\\s+options?)?\\s+of\\s+your\\s+choice\\b`, "i"));
    if ( !match ) continue;
    const from = text.slice(match.index).match(/^[^.]*?\b([a-z]+)\s+class\b/i);
    return { subtype, count: NUMBERS[match[1].toLowerCase()], className: from ? from[1].toLowerCase() : "" };
  }
  return null;
}

/**
 * The choice to add to a feat whose text names one its data lacks.
 * @param {object} item
 * @param {string} item.type         Item type.
 * @param {string} item.featType     `system.type.value`.
 * @param {string} item.description
 * @param {boolean} item.hasChoice   It already has an item choice of its own.
 * @returns {object|null}  Advancement source data.
 */
export function featPickAdvancement({ type, featType, description, hasChoice }) {
  if ( (type !== "feat") || (featType !== "feat") || hasChoice ) return null;
  const pick = describedPick(description);
  if ( !pick ) return null;
  return {
    _id: FEAT_PICK_ADVANCEMENT_ID, type: "ItemChoice", level: 0, name: "", hint: "",
    configuration: {
      allowDrops: true, choices: { 0: { count: pick.count, replacement: false } }, pool: [],
      restriction: { type: "class", subtype: pick.subtype }, sorting: "a", spell: null, type: "feat"
    },
    value: { added: {}, replaced: {} }
  };
}

/** "Fighting Style: Dueling" and "Additional Fighting Style: Dueling" are the same option, "Dueling". */
export const optionName = name => String(name).split(":").at(-1).trim();

const lower = s => String(s).toLowerCase();

/**
 * The options of a kind that a character may take, one of each name.
 * @param {object[]} feats  Catalog feat entries.
 * @param {object} input
 * @param {string} input.subtype
 * @param {string} [input.className]   The class the options belong to, from the feat's text.
 * @param {boolean} [input.hasClass]   The character has levels in that class.
 * @param {number} [input.level]       Levels in that class (the character's level without it).
 * @param {Set<string>} [input.held]   Identifiers the character has (for pact prerequisites).
 * @param {Set<string>} [input.owned]  Lowercase option names the character already has.
 * @param {string[]} [input.classNames]  The names of the world's classes, to spot one named as a prerequisite.
 * @returns {object[]}  Catalog entries.
 */
export function pickOptions(feats, { subtype, className = "", hasClass = false, level = 1, held = new Set(),
  owned = new Set(), classNames = [] }) {
  const kind = KINDS.find(k => k.subtype === subtype);
  // The container feature ("Eldritch Invocations", "Metamagic") isn't one of its own options.
  const container = new RegExp(`^(?:additional )?(?:${kind?.words ?? "$^"})(?: options)?$`, "i");
  const others = classNames.map(lower).filter(c => c !== className);

  const fits = feat => {
    const ofKind = (feat.featSubtype === subtype) || ((subtype === "metamagic") && /^metamagic:/i.test(feat.name));
    if ( !ofKind || container.test(feat.name.trim()) || owned.has(lower(optionName(feat.name))) ) return false;
    const requirement = lower(feat.requirement ?? "");
    // Another class's option (the Paladin's Blessed Warrior for a Fighter's list).
    if ( others.some(c => requirement.includes(c)) ) return false;
    // Only invocations have real prerequisites: "you can choose it only if you're a warlock". On the others an import's
    // level just records which class feature the option came from.
    if ( subtype !== "eldritchInvocation" ) return true;
    const { level: needed = 0, items = [] } = feat.prerequisites ?? {};
    // Invocations start at Warlock level 2 (2014), so a prerequisite of 2 or less is none.
    if ( !hasClass ) return (needed <= BASE_INVOCATION_LEVEL) && !items.length;
    return (needed <= Math.max(level, BASE_INVOCATION_LEVEL)) && (!items.length || items.some(i => held.has(i)));
  };

  const seen = new Set();
  return feats.filter(fits)
    .sort((a, b) => optionName(a.name).localeCompare(optionName(b.name)))
    .filter(feat => {
      const key = lower(optionName(feat.name));
      if ( seen.has(key) ) return false;
      seen.add(key);
      return true;
    });
}
