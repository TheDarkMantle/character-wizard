import { getSetting } from "../settings.mjs";
import { matchesRules, rulesFor } from "../content/catalog-logic.mjs";
import { spellsMatching, uniqueByName } from "../advancement/slots.mjs";
import { tableCantrips } from "./table-source.mjs";
import {
  expandedSpellNames, greyHeld, heldNames, describedCantrips, highestSlotLevel, offerUnlisted, planLevelSpells, planSpells, spellListFor,
  spellsBetween, spellsNamed, swapAllowance,
  thirdCasterCantrips
} from "./plan.mjs";

/**
 * The spells step, Foundry side: reads what a spellcasting class picks off the (prepared) clone of the actor,
 * builds the choice slots, and later turns the selections into spell items.
 */

/** Prefix of the slot keys, so they never clash with a picker step's keys ("class:...", "species:..."). */
const KEY = "spells";

/** Is the compendium a spell comes from switched on in the GM's content settings? */
function inEnabledPack(uuid) {
  const collection = foundry.utils.parseUuid(uuid)?.collection;
  const pack = collection?.collection;
  if ( !(collection instanceof foundry.documents.collections.CompendiumCollection) ) return true;
  return getSetting("contentSources")[pack]?.enabled !== false;
}

/**
 * Every spell the class may pick: its spell list (from any compendium or world journal the system has read lists from),
 * plus any spell in the world's Items folder that no list claims, since those are homebrew. Kept to the world's
 * rules and to enabled compendiums, with one copy of each name.
 */
export function classSpells(identifier, ruleset) {
  const registry = dnd5e.registry.spellLists;
  const listed = registry.forType("class", identifier)?.indexes ?? [];
  const unlisted = game.items.filter(i => (i.type === "spell") && offerUnlisted(true, registry.forSpell(i.uuid).size));
  const fits = i => matchesRules({ rules: rulesFor(i) }, ruleset.rules, ruleset.untagged) && inEnabledPack(i.uuid);
  return uniqueByName([...listed, ...unlisted].filter(fits));
}

/** The classes with spell lists, whether or not the world has each class as content. */
const CASTER_CLASSES = ["artificer", "bard", "cleric", "druid", "paladin", "ranger", "sorcerer", "warlock", "wizard"];

/**
 * Every spell on any class's list, for a choice that names a level or school but no list (Shadow Touched: a level 1
 * Illusion or Necromancy spell).
 * @param {Iterable<string>} identifiers  Classes in the world, on top of the standard casters.
 * @param {{rules: string, untagged: string}} ruleset
 */
export function anySpells(identifiers, ruleset) {
  return uniqueByName([...new Set([...CASTER_CLASSES, ...identifiers])].flatMap(id => classSpells(id, ruleset)));
}

/**
 * Spells a patron or similar feature adds to the class' list ("The Great Old One lets you choose from an expanded list
 * of spells when you learn a warlock spell"). The system's own lists cover its SRD subclasses; imports only describe the
 * list in a table, so the names are read from the feature's description and looked up among every class' spells.
 * @param {Actor5e} clone
 * @param {{rules: string, untagged: string}} ruleset
 */
export function expandedSpells(clone, ruleset) {
  const registry = dnd5e.registry.spellLists;
  const found = [];
  const fits = i => matchesRules({ rules: rulesFor(i) }, ruleset.rules, ruleset.untagged) && inEnabledPack(i.uuid);
  // The system's subclass spell lists, for a subclass that has one.
  for ( const subclass of clone.items.filter(i => i.type === "subclass") ) {
    const id = subclass.system.identifier || subclass.identifier;
    for ( const key of new Set([id, id?.replace(/^the-/, "")]) ) {
      if ( key ) found.push(...(registry.forType("subclass", key)?.indexes ?? []));
    }
  }
  // Lists described in text.
  const describesExpansion = i => /expanded spell/i.test(i.name)
    || ((i.type === "subclass") && /expanded (list|spell)/i.test(i.system.description?.value ?? ""));
  const names = clone.items.filter(describesExpansion).flatMap(i => expandedSpellNames(i.system.description?.value));
  if ( names.length ) {
    const everything = registry.options.filter(o => o.type === "class").flatMap(o => registry.forType(o.value)?.indexes ?? []);
    const world = game.items.filter(i => i.type === "spell");
    // Among the copies that fit the world's rules: the 2024 Dissonant Whispers must not hide the 2014 one.
    found.push(...spellsNamed([...everything, ...world], names, fits));
  }
  return uniqueByName(found.filter(fits));
}

/** "Cantrip · Evocation" or "Level 1 · Evocation". */
function describeSpell(spell) {
  const level = Number(spell.system?.level ?? 0);
  const school = CONFIG.DND5E.spellSchools?.[spell.system?.school]?.label;
  const head = level ? game.i18n.format("CHARWIZ.Spells.Level", { level }) : game.i18n.localize("CHARWIZ.Spells.Cantrip");
  return school ? `${head} · ${school}` : head;
}

const toOption = spell => ({
  value: spell.uuid, uuid: spell.uuid, label: spell.name, img: spell.img, detail: describeSpell(spell),
  level: Number(spell.system?.level ?? 0)
});

/** What a class needs, read from its data on the clone. */
function readClass(cls, clone, fromTable = 0) {
  // The class's own casting, or its subclass's (Eldritch Knight, Arcane Trickster).
  const casting = cls.spellcasting ?? cls.system.spellcasting;
  const scale = id => Number(cls.scaleValues?.[id]?.value ?? cls.subclass?.scaleValues?.[id]?.value ?? 0) || 0;
  let maxLevel = highestSlotLevel(clone.system.spells);
  // A caster whose slots are all one level (Warlock, Apothecary) has 1st-level ones if the system doesn't report them yet.
  const kind = CONFIG.DND5E.spellcasting[casting.type];
  if ( (kind?.type === "single") && !maxLevel ) maxLevel = 1;
  const maxPrepared = Number(casting.preparation?.max) || scale("max-prepared");
  // A prepared caster always has at least one spell prepared, even with a negative ability modifier.
  const prepared = (casting.preparation?.formula || maxPrepared) ? Math.max(1, maxPrepared) : 0;
  return {
    identifier: cls.system.identifier || cls.identifier,
    list: spellListFor(cls.system.identifier || cls.identifier, cls.subclass?.system.identifier || cls.subclass?.identifier),
    level: cls.system.levels || 1,
    cantrips: scale("cantrips-known")
      || thirdCasterCantrips(cls.subclass?.system.identifier || cls.subclass?.identifier, cls.system.levels || 1)
      // For a class with no figure in its data: its table in the installed content, then what its feature says.
      || fromTable
      || Math.max(0, ...clone.items.filter(i => (i.type === "feat") && (i.system.type?.value === "class"))
        .map(i => describedCantrips(i.system.description?.value, cls.system.identifier || cls.identifier))),
    known: scale("spells-known"),
    prepared,
    maxLevel,
    // The spells take the class's own casting method, so they use its slots.
    method: kind ? casting.type : "spell"
  };
}

/** Does this class cast spells at all? */
export function isCaster(cls) {
  const progression = (cls.spellcasting ?? cls.system.spellcasting)?.progression;
  return !!progression && (progression !== "none");
}

/**
 * The choice slots the spells step shows, one set per spellcasting class on the clone.
 * @param {object} input
 * @param {Actor5e} input.clone  The simulated actor, after every pick has been applied.
 * @param {Record<string, string[]>} input.selections
 * @param {{rules: string, untagged: string}} input.ruleset
 * @returns {import("../advancement/slots.mjs").ChoiceSlot[]}
 */
export async function spellSlots({ clone, selections, ruleset }) {
  const out = [];
  // What the character already has (a species' cantrip, a feat's spell) can't be taken a second time.
  const held = heldNames(clone.items.filter(i => i.type === "spell"));
  const localize = key => game.i18n.localize(key);
  for ( const cls of clone.items.filter(i => (i.type === "class") && isCaster(i)) ) {
    const info = readClass(cls, clone, await tableCantrips(cls));
    const plan = planSpells(info);
    if ( plan.mode === "none" && !plan.cantrips ) continue;
    // A patron's expanded list adds to the class' own.
    const pool = uniqueByName([...classSpells(info.list, ruleset), ...expandedSpells(clone, ruleset)]);
    const base = { source: "spells", itemName: cls.name, hostId: info.identifier, kind: "item" };
    const add = (role, title, hint, count, options) => {
      const key = `${KEY}:${info.identifier}:${role}`;
      out.push({ ...base, key, title, hint, count, options: greyHeld(options.map(toOption), held),
        spell: { identifier: info.identifier, method: info.method, role } });
    };

    if ( plan.cantrips ) {
      add("cantrips", localize("CHARWIZ.Spells.Cantrips"), localize("CHARWIZ.Spells.CantripsHint"), plan.cantrips,
        spellsMatching(pool, { level: "0" }));
    }
    const leveled = spellsBetween(pool, 1, info.maxLevel);
    if ( plan.mode === "known" ) {
      add("spells", localize("CHARWIZ.Spells.Known"), localize("CHARWIZ.Spells.KnownHint"), plan.spells, leveled);
    } else if ( plan.mode === "prepared" ) {
      add("spells", localize("CHARWIZ.Spells.Prepared"), localize("CHARWIZ.Spells.PreparedHint"), plan.spells, leveled);
    } else if ( plan.mode === "spellbook" ) {
      add("book", localize("CHARWIZ.Spells.Book"), localize("CHARWIZ.Spells.BookHint"), plan.spells, leveled);
      // Preparing comes from the spellbook, so it can't start until some spells are in it.
      const book = new Set(selections[`${KEY}:${info.identifier}:book`] ?? []);
      const inBook = leveled.filter(s => book.has(s.uuid));
      if ( inBook.length ) {
        add("prepared", localize("CHARWIZ.Spells.Prepared"), localize("CHARWIZ.Spells.PreparedFromBookHint"),
          Math.min(plan.prepared, plan.spells), inBook);
      }
    }
  }
  return out;
}

/**
 * The spell choices for one new class level.
 * @param {object} input
 * @param {Actor5e} input.clone  The simulated actor, with the class already at its new level.
 * @param {string} input.classId
 * @param {Record<string, string[]>} input.selections
 * @param {{rules: string, untagged: string}} input.ruleset
 * @returns {import("../advancement/slots.mjs").ChoiceSlot[]}
 */
export async function levelSpellSlots({ clone, classId, selections, ruleset }) {
  const cls = clone.items.get(classId);
  if ( !cls || !isCaster(cls) ) return [];
  const info = readClass(cls, clone, await tableCantrips(cls));
  const pool = uniqueByName([...classSpells(info.list, ruleset), ...expandedSpells(clone, ruleset)]);
  const listed = heldNames(pool);
  const spells = clone.items.filter(i => i.type === "spell");

  // The class's own picks: not spells a feature granted, and not ones always prepared. A spell added by hand has no
  // source, so it counts when it is on the class's list.
  const own = spells.filter(i => {
    if ( i.flags.dnd5e?.advancementOrigin || (i.system.prepared === 2) ) return false;
    const source = i.system.sourceItem;
    return source ? (source === `class:${info.identifier}`) : listed.has(i.name.toLowerCase());
  });
  const leveledOwn = own.filter(i => i.system.level > 0);
  const counted = info.known ? leveledOwn : leveledOwn.filter(i => i.system.prepared === 1);
  const plan = planLevelSpells({
    identifier: info.identifier, cantrips: info.cantrips, prepared: info.known || info.prepared, maxLevel: info.maxLevel,
    // A class that knows its spells has all of them ready, however they were marked on the sheet.
    have: { cantrips: own.length - leveledOwn.length, prepared: counted.length }
  });

  const held = heldNames(spells);
  const localize = key => game.i18n.localize(key);
  const out = [];
  const existing = list => list.map(i => ({ value: i.uuid, uuid: i.uuid, label: i.name, img: i.img, level: i.system.level }));
  // What the class already has, shown ticked in the Manage Spells window.
  const current = {
    cantrips: existing(own.filter(i => i.system.level === 0)),
    spells: existing(counted),
    book: existing(leveledOwn),
    prepared: existing(leveledOwn.filter(i => i.system.prepared === 1))
  };
  const allowance = swapAllowance(info.identifier, cls.subclass?.system.identifier || cls.subclass?.identifier,
    ruleset.rules);
  const add = (role, title, hint, count, offered) => {
    // A class that may replace a spell lists the old ones among the choices, ticked, and asks for the whole total.
    const swaps = (allowance[role] && current[role]?.length) ? allowance[role] : 0;
    const kept = swaps ? current[role] : [];
    const names = heldNames(kept.map(k => ({ name: k.label })));
    const options = swaps ? [...kept, ...offered.filter(o => !names.has(o.label.toLowerCase()))] : offered;
    // Never ask for more than there is to pick.
    const needed = kept.length + Math.min(count, offered.filter(o => !o.disabled).length);
    if ( !needed ) return;
    const key = `${KEY}:level:${info.identifier}:${role}`;
    out.push({ source: "spells", itemName: cls.name, hostId: info.identifier, kind: "item", key, title, hint, count: needed,
      options, current: current[role], swaps, ...(swaps ? { defaultSelection: kept.map(k => k.value) } : {}), spell: { identifier: info.identifier, method: info.method, role } });
  };
  const offer = list => greyHeld(list.map(toOption), held);

  add("cantrips", localize("CHARWIZ.Spells.Cantrips"), localize("CHARWIZ.Spells.CantripsHint"), plan.cantrips,
    offer(spellsMatching(pool, { level: "0" })));
  const leveled = spellsBetween(pool, 1, info.maxLevel);
  add("spells", localize("CHARWIZ.Spells.Prepared"), localize("CHARWIZ.Spells.PreparedHint"), plan.spells, offer(leveled));
  add("book", localize("CHARWIZ.Spells.Book"), localize("CHARWIZ.LevelUp.BookHint"), plan.book, offer(leveled));
  if ( plan.prepare ) {
    // Preparing comes from the spellbook: what is already in it unprepared, and what was just added.
    const inBook = leveledOwn.filter(i => !i.system.prepared)
      .map(i => ({ value: i.uuid, uuid: i.uuid, label: i.name, img: i.img, level: i.system.level }));
    const added = new Set(selections[`${KEY}:level:${info.identifier}:book`] ?? []);
    add("prepared", localize("CHARWIZ.Spells.Prepared"), localize("CHARWIZ.Spells.PreparedFromBookHint"), plan.prepare,
      [...inBook, ...leveled.filter(s => added.has(s.uuid)).map(toOption)]);
  }
  return out;
}

/**
 * Item data for the chosen spells, ready to add to the actor. Spellbook spells are added too, prepared only
 * if the player prepared them; every other spell is prepared.
 * @param {import("../advancement/slots.mjs").ChoiceSlot[]} slots  The spells step's slots.
 * @param {Record<string, string[]>} selections
 * @returns {Promise<object[]>}
 */
export async function spellItems(slots, selections) {
  const prepared = new Set(slots.filter(s => s.spell?.role === "prepared").flatMap(s => selections[s.key] ?? []));
  const seen = new Set();
  const items = [];
  for ( const slot of slots ) {
    const { role, identifier, method } = slot.spell ?? {};
    if ( !role || (role === "prepared") ) continue;
    for ( const uuid of selections[slot.key] ?? [] ) {
      if ( seen.has(uuid) ) continue;
      seen.add(uuid);
      const source = await fromUuid(uuid);
      if ( !source ) continue;
      const data = foundry.utils.deepClone(game.items.fromCompendium(source, { keepId: false }));
      data._id = foundry.utils.randomID();
      foundry.utils.setProperty(data, "flags.dnd5e.sourceId", uuid);
      const ready = (role === "spells") || ((role === "book") && prepared.has(uuid));
      foundry.utils.mergeObject(data, { system: { method, prepared: ready ? 1 : 0, sourceItem: `class:${identifier}` } });
      items.push(data);
    }
  }
  return items;
}
