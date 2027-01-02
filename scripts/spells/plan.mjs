/**
 * Pure helpers for the spells step: how many spells a class picks, and which spells to offer.
 * The Foundry side (`builder.mjs`) reads the numbers off the class and the actor and feeds them in here.
 */

/** Spells a Wizard writes into the spellbook at 1st level (the system doesn't store this). */
export const WIZARD_BOOK = 6;

/** Extra spellbook spells per Wizard level after the first. */
const WIZARD_BOOK_PER_LEVEL = 2;

/**
 * @typedef {object} SpellPlan
 * @property {"none"|"known"|"prepared"|"spellbook"} mode
 * @property {number} cantrips  Cantrips to pick.
 * @property {number} spells    Leveled spells to pick: spells known, spells prepared, or the spellbook.
 * @property {number} prepared  Spellbook casters only: how many of the spellbook to prepare.
 */

/**
 * Work out what a spellcasting class picks at creation.
 * - A class with a "spells known" figure (2014 Bard, Sorcerer, Warlock) picks that many.
 * - A Wizard fills a spellbook and then prepares some of it.
 * - Other prepared casters (Cleric, Druid, and every 2024 caster) pick the spells they have prepared.
 * @param {object} input
 * @param {string} input.identifier    Class identifier.
 * @param {number} [input.level=1]     Class level.
 * @param {number} [input.cantrips=0]  Cantrips known.
 * @param {number} [input.known=0]     Spells known (a scale value some classes have).
 * @param {number} [input.prepared=0]  Spells the class can prepare.
 * @param {number} [input.maxLevel=0]  Highest spell level the character has slots for.
 * @returns {SpellPlan}
 */
export function planSpells({ identifier, level = 1, cantrips = 0, known = 0, prepared = 0, maxLevel = 0 }) {
  const cantripCount = Math.max(0, Math.floor(cantrips));
  const empty = { mode: "none", cantrips: cantripCount, spells: 0, prepared: 0 };
  if ( maxLevel < 1 ) return empty;
  if ( identifier === "wizard" ) {
    const book = WIZARD_BOOK + (WIZARD_BOOK_PER_LEVEL * Math.max(0, level - 1));
    return { mode: "spellbook", cantrips: cantripCount, spells: book, prepared: Math.min(book, Math.max(0, Math.floor(prepared))) };
  }
  if ( known > 0 ) return { mode: "known", cantrips: cantripCount, spells: Math.floor(known), prepared: 0 };
  if ( prepared > 0 ) return { mode: "prepared", cantrips: cantripCount, spells: Math.floor(prepared), prepared: 0 };
  return empty;
}

/**
 * What a class picks on gaining a level: only the difference between what the new level allows and what the character
 * already has. A Wizard also writes two more spells into the spellbook.
 * @param {object} input
 * @param {string} input.identifier     Class identifier.
 * @param {number} [input.cantrips=0]   Cantrips known at the new level.
 * @param {number} [input.prepared=0]   Spells the class can prepare at the new level (or knows).
 * @param {number} [input.maxLevel=0]   Highest spell level the character has slots for.
 * @param {{cantrips: number, prepared: number}} input.have  The class's own spells the character has now.
 * @returns {{ cantrips: number, spells: number, book: number, prepare: number }}
 */
export function planLevelSpells({ identifier, cantrips = 0, prepared = 0, maxLevel = 0, have }) {
  const need = (target, held) => Math.max(0, Math.floor(target) - held);
  const casts = maxLevel >= 1;
  const wizard = identifier === "wizard";
  return {
    cantrips: need(cantrips, have.cantrips),
    spells: (casts && !wizard) ? need(prepared, have.prepared) : 0,
    book: (casts && wizard) ? WIZARD_BOOK_PER_LEVEL : 0,
    prepare: (casts && wizard) ? need(prepared, have.prepared) : 0
  };
}

/** Subclasses that give a non-casting class its spells, with the class list they pick from (2024). */
export const SUBCLASS_SPELL_LISTS = Object.freeze({ "eldritch-knight": "wizard", "arcane-trickster": "wizard" });

/**
 * The spell list a character's class picks from.
 * @param {string} classIdentifier
 * @param {string} [subclassIdentifier]
 */
export function spellListFor(classIdentifier, subclassIdentifier) {
  return SUBCLASS_SPELL_LISTS[subclassIdentifier] ?? classIdentifier;
}

/** Who may replace a spell on gaining a level. Spells changed on a long rest are left to the sheet. */
const SWAPPERS = new Set(["bard", "sorcerer", "warlock", "eldritch-knight", "arcane-trickster"]);

/**
 * How many of the spells already known a level-up may replace.
 * @param {string} classIdentifier
 * @param {string} [subclassIdentifier]
 * @param {string} [rules="2024"]  In 2014 the Ranger also swaps a spell, and nobody swaps a cantrip.
 * @returns {{ cantrips: number, spells: number }}
 */
export function swapAllowance(classIdentifier, subclassIdentifier, rules = "2024") {
  const swaps = SWAPPERS.has(classIdentifier) || SWAPPERS.has(subclassIdentifier)
    || ((rules === "2014") && (classIdentifier === "ranger"));
  return { cantrips: (swaps && (rules !== "2014")) ? 1 : 0, spells: swaps ? 1 : 0 };
}

/**
 * Cantrips an Eldritch Knight or Arcane Trickster knows (the Trickster's Mage Hand aside), for an import whose subclass
 * has no figure for it.
 */
export function thirdCasterCantrips(subclassIdentifier, level) {
  if ( !SUBCLASS_SPELL_LISTS[subclassIdentifier] || (level < 3) ) return 0;
  return (level >= 10) ? 3 : 2;
}

/** The highest spell level with slots, from a map of slot maximums by level ({ 1: 2, 2: 0 }) and the pact slot level. */
export function highestSpellLevel(slotMaximums = {}, pactLevel = 0) {
  const levels = Object.entries(slotMaximums).filter(([, max]) => max > 0).map(([level]) => Number(level));
  return Math.max(0, pactLevel, ...levels);
}

/**
 * Is a class feature's spell pick one the spells step already makes? Only when it draws on the class's own list. A pick
 * from another list (the Chemist's Wizard cantrip, the Nature Domain's Druid cantrip) has to be asked as its own choice.
 * @param {Iterable<string>} lists   The pick's spell lists, such as "class:wizard". None means the class's own.
 * @param {string} spellList         The list the character's class picks from.
 */
export function coveredBySpellsStep(lists, spellList) {
  const all = Array.from(lists ?? []);
  return !all.length || all.includes(`class:${spellList}`);
}

/**
 * The highest spell level a character has slots for, whatever kind of slot: numbered ones by their number, single-level
 * ones (Pact Magic, the Apothecary's) by the level they report.
 * @param {Record<string, {max?: number, level?: number}>} [spells]  `system.spells`.
 */
export function highestSlotLevel(spells = {}) {
  const numbered = {};
  let single = 0;
  for ( const [key, slot] of Object.entries(spells) ) {
    if ( !(Number(slot?.max) > 0) ) continue;
    const number = key.match(/^spell(\d+)$/)?.[1];
    if ( number ) numbered[number] = slot.max;
    else single = Math.max(single, Number(slot.level) || 0);
  }
  return highestSpellLevel(numbered, single);
}

const COUNTS = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6 };

/**
 * Cantrips a feature's text says the class knows, for a class whose data has no figure (the Drakkenheim Apothecary:
 * "You know three cantrips of your choice from the apothecary spell list").
 * @param {string} html
 * @param {string} classIdentifier
 * @returns {number}  0 when the text doesn't say so for this class.
 */
export function describedCantrips(html, classIdentifier) {
  const text = String(html ?? "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
  const match = text.match(/\byou know (one|two|three|four|five|six) cantrips of your choice from the ([a-z]+) spell list\b/i);
  return (match && (match[2].toLowerCase() === classIdentifier)) ? COUNTS[match[1].toLowerCase()] : 0;
}

/** Spells of one level range, sorted by level then name. */
export function spellsBetween(spells, min, max) {
  const level = s => Number(s.system?.level ?? 0);
  return spells.filter(s => (level(s) >= min) && (level(s) <= max))
    .sort((a, b) => (level(a) - level(b)) || String(a.name).localeCompare(String(b.name)));
}

/** Lowercase names of everything the character already has, for greying out repeats. */
export function heldNames(items = []) {
  return new Set(Array.from(items, i => String(i.name).toLowerCase()));
}

/**
 * Mark options the character already has (a cantrip from their species, a spell a feat gave) as disabled.
 * @param {{ label: string, disabled?: boolean }[]} options
 * @param {Set<string>} held  From `heldNames`.
 */
export function greyHeld(options, held) {
  return options.map(o => (held.has(String(o.label).toLowerCase()) ? { ...o, disabled: true } : o));
}

/**
 * Should a spell outside every spell list be offered? Spells in the world's Items folder are usually homebrew
 * and have no list, so they are offered to every caster. A spell on some other class' list is not.
 * @param {boolean} inWorld     Whether the spell is a world item.
 * @param {number} listCount    How many spell lists contain it.
 */
export function offerUnlisted(inWorld, listCount) {
  return inWorld && (listCount === 0);
}

/** A spell name as a lookup key: lowercase, curly apostrophes straightened, spaces collapsed. */
export function spellKey(name = "") {
  return String(name).toLowerCase().replace(/[’‘`]/g, "'").replace(/\s+/g, " ").trim();
}

/**
 * Spell names from a patron's "Expanded Spell List" description. Imports lay it out as a table of spell level and
 * spells ("1st | dissonant whispers, Tasha's hideous laughter"); the rows with a level in the first cell are read.
 * @param {string} html  The feature's (or subclass') description.
 * @returns {string[]}   Spell names as keys (see `spellKey`).
 */
export function expandedSpellNames(html) {
  // The system's own lists link each spell (@UUID[...]{Burning Hands}); only the link's label is the name.
  const plain = fragment => String(fragment).replace(/@UUID\[[^\]]*\](?:\{([^}]*)\})?/g, "$1")
    .replace(/<[^>]+>/g, " ").replace(/&amp;/g, "&").replace(/&nbsp;/g, " ").replace(/\s+/g, " ").trim();
  const names = [];
  for ( const row of String(html ?? "").matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/gi) ) {
    const cells = Array.from(row[1].matchAll(/<t[dh][^>]*>([\s\S]*?)<\/t[dh]>/gi), m => plain(m[1]));
    if ( (cells.length < 2) || !/^\d+(st|nd|rd|th)?([- ]level)?$/i.test(cells[0]) ) continue;
    for ( const name of cells[1].split(",") ) if ( name.trim() ) names.push(spellKey(name));
  }
  return [...new Set(names)];
}

/**
 * The spells whose names are in a list of keys, one per name.
 * @param {{ name: string }[]} spells
 * @param {string[]} keys
 * @param {(spell: object) => boolean} [accept]  Which copies are allowed. A name often exists in both the 2014 and 2024
 *   versions, so the choice has to be made among the copies that fit, not after taking the first one.
 */
export function spellsNamed(spells, keys, accept = () => true) {
  const wanted = new Set(keys);
  const found = new Map();
  for ( const spell of spells ) {
    const key = spellKey(spell.name);
    if ( wanted.has(key) && !found.has(key) && accept(spell) ) found.set(key, spell);
  }
  return [...found.values()];
}

/**
 * The spell list a source fixes for a generic feat it grants. The SRD's Acolyte grants "Magic Initiate" with every list open
 * but says "Magic Initiate (Cleric)" in its text.
 * @param {string} html       The granting background's (or species') description.
 * @param {string} featName   The feat's name ("Magic Initiate").
 * @param {string[]} lists    The lists the feat allows ("class:cleric", ...).
 * @returns {string|null}     One of `lists`, or null when the text names none.
 */
export function grantedSpellList(html, featName, lists = []) {
  const text = String(html ?? "").replace(/@UUID\[[^\]]*\](?:\{([^}]*)\})?/g, "$1").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
  const escaped = String(featName).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const named = text.match(new RegExp(`${escaped}\\s*\\(([A-Za-z]+)\\)`, "i"))?.[1];
  const id = named && `class:${named.toLowerCase()}`;
  return (id && lists.includes(id)) ? id : null;
}
