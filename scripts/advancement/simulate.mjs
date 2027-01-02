import { languageShortfall } from "../content/language-count.mjs";
import { HeadlessAdvancer } from "./apply.mjs";
import { isStrayStyleCantrips } from "../content/style-cantrips.mjs";
import { describedInfusions, INFUSION_SUBTYPE, INFUSIONS_COLUMN, infusionOptions } from "../content/infusions.mjs";
import { tableColumn } from "../spells/table-source.mjs";
import { describedPick, FEAT_PICK_ADVANCEMENT_ID, optionName, pickOptions } from "../content/described-picks.mjs";
import {
  featsMatching, fightingStyleRestriction, groupTraitSlots, heldIdentifiers, meetsPrerequisites, spellsMatching, standardPoints, tally, traitGroups, uniqueByName,
  withoutBlocked
} from "./slots.mjs";
import { isDraconicAncestry, stripTitlePrefix, traitOptionLabel, traitTitleKey } from "./naming.mjs";
import { featPrerequisites, matchesRules, rulesFor, subclassesFor } from "../content/catalog-logic.mjs";
import { anySpells, isCaster, levelSpellSlots, spellSlots } from "../spells/builder.mjs";
import { coveredBySpellsStep, grantedSpellList, spellListFor } from "../spells/plan.mjs";
import { describedFeatName, featUuidNamed } from "../content/background-feat.mjs";
import { mergePrerequisites, textPrerequisites } from "../content/feat-prerequisites.mjs";

/** Prerequisites of a feat by UUID: the system's data merged with the line in its description. Read once per feat. */
const prerequisiteCache = new Map();

/**
 * @param {string} uuid
 * @returns {Promise<{level: number, items: string[]}|null>}  Null for anything that isn't a feat.
 */
async function prerequisitesFor(uuid) {
  if ( !prerequisiteCache.has(uuid) ) {
    let found = null;
    try {
      const doc = await fromUuid(uuid);
      if ( doc?.type === "feat" ) {
        found = mergePrerequisites(featPrerequisites(doc.system), textPrerequisites(doc.system.description?.value));
      }
    } catch(err) {
      // A feat that can't be read is offered rather than breaking the whole choice.
      console.warn(`character-wizard | Could not read the prerequisites of ${uuid}`, err);
    }
    prerequisiteCache.set(uuid, found);
  }
  return prerequisiteCache.get(uuid);
}

/**
 * Keep the feats the character qualifies for. Reads each feat's document, so it is only done for a short list (the Eldritch
 * Invocations). If nothing would be left, the list is returned unchanged: a choice nobody can finish is worse.
 * @param {string[]} uuids
 * @param {{level: number, held: Set<string>}} character
 */
async function qualifying(uuids, character) {
  if ( uuids.length > 150 ) return uuids;
  const kept = [];
  for ( const uuid of uuids ) {
    const prerequisites = await prerequisitesFor(uuid);
    if ( !prerequisites || meetsPrerequisites({ prerequisites }, character) ) kept.push(uuid);
  }
  return kept.length ? kept : uuids;
}

/** Does a style this feature offers ask for cantrips itself (Druidic Warrior, Blessed Warrior)? */
async function optionsAskForCantrips(item) {
  const uuids = Array.from(item.advancement.byType.ItemChoice ?? [], a => a.configuration)
    .filter(c => c.type === "feat").flatMap(c => Array.from(c.pool ?? [], p => p.uuid));
  for ( const uuid of uuids ) {
    const option = await fromUuid(uuid);
    if ( Array.from(option?.advancement?.byType.ItemChoice ?? []).some(a => a.configuration.type === "spell") ) return true;
  }
  return false;
}

/**
 * Discover the choices a set of picks asks for, by running the system's own advancements on a clone.
 *
 * The engine's resolver is where the player's decisions come in. Each time an advancement needs input,
 * the resolver records a slot. If the selections already cover that slot it returns the data `apply()`
 * expects; otherwise it skips the advancement, so features it would have granted (and the choices they
 * carry) show up on a later pass once the player has decided.
 *
 * Nothing is written to any actor here. Rerun after every selection. To build the character, call
 * `runPicks` with the real actor and commit the returned engine.
 *
 * @param {object} options
 * @param {Actor5e|null} options.actor        Level-0 actor to build onto, or null for a throwaway one.
 * @param {Record<string, {uuid: string}>} options.picks   Picks by wizard step: species, class, background.
 * @param {Record<string, string[]>} options.selections    Chosen option values by slot key.
 * @param {{byType: Record<string, object[]>}} options.catalog  Built catalog (for feat searches).
 * @param {{rules: string, untagged: string}} [options.ruleset]  The world's rules, to keep spells to the right edition.
 * @param {Record<string, number>} [options.abilities]  Base ability scores the player set. Applied first, so the species'
 *   and background's increases add to them.
 * @param {string[]} [options.order]  Which picks to apply first. Follows the wizard's step order, so a choice is checked
 *   against what earlier steps already gave the character.
 * @param {boolean} [options.tashas]  Tasha's "Customizing Your Origin": a species' ability score increases can go to any ability.
 * @param {Set<string>} [options.blocked]  Trait keys the GM has hidden from choices (languages). Grants still apply.
 * @returns {Promise<{ slots: import("./slots.mjs").ChoiceSlot[], deferred: string[] }>}
 *   `deferred` lists advancements the wizard doesn't handle yet (spell picks, ability score changes,
 *   unknown types) as "Item: Title".
 */
export async function discoverSlots(options) {
  const { slots, deferred, finals } = await runPicks(options);
  return { slots, deferred, finals };
}

/**
 * Same as `discoverSlots`, but also returns the engine so the caller can `engine.commit()` the result.
 * @param {{classId: string, hitPoints: number|string}} [options.levelUp]  Raise this class of `actor` by a level instead
 *   of adding picks. `hitPoints` is the roll, or "avg".
 * @returns {Promise<{ slots: import("./slots.mjs").ChoiceSlot[], deferred: string[], engine: HeadlessAdvancer,
 *   finals: Record<string, number> }>}  `finals` are the ability scores once everything has been applied.
 */
export async function runPicks({ actor, picks, selections, catalog, blocked = new Set(), tashas = false, order = ["species", "class", "background"], abilities = {},
  ruleset = { rules: "2024", untagged: "show" }, levelUp = null }) {
  const slots = new Map();
  const deferred = new Set();
  let source = levelUp ? "level" : null;
  /** Picked item UUID → wizard step it belongs to. */
  const ownerByUuid = new Map(Object.entries(picks).filter(([, p]) => p?.uuid).map(([step, p]) => [p.uuid, step]));

  const addSlot = slot => {
    // A slot with nothing to pick would block Next forever, so report it instead.
    if ( !slot.options.length ) deferred.add(`${slot.itemName}: ${slot.title}`);
    else if ( !slots.has(slot.key) ) slots.set(slot.key, slot);
  };
  const optionFor = (uuid, title = "") => {
    const doc = fromUuidSync(uuid);
    return { value: uuid, uuid, label: stripTitlePrefix(doc?.name ?? uuid, title), img: doc?.img };
  };

  /**
   * Spells an open spell choice can offer, from the system's spell lists, kept to the world's ruleset.
   * With no list, any spell of the level and school. Returns null when the restriction can't be resolved here (nothing
   * to narrow it by, or a level relative to the character).
   */
  const spellOptions = restriction => {
    const lists = Array.from(restriction.list ?? []);
    if ( ["available", "availableNoCantrips"].includes(restriction.level) ) return null;
    const bounded = ((restriction.level ?? "") !== "") || Array.from(restriction.school ?? []).length;
    if ( !lists.length && !bounded ) return null;
    const indexes = lists.length ? lists.flatMap(id => dnd5e.registry.spellLists.forType(id)?.indexes ?? [])
      : anySpells(catalog.byType.class.map(c => c.identifier), ruleset);
    const inRuleset = indexes.filter(i => matchesRules({ rules: rulesFor(i) }, ruleset.rules, ruleset.untagged));
    return uniqueByName(spellsMatching(inRuleset, { level: restriction.level, school: restriction.school }))
      .map(i => ({ value: i.uuid, uuid: i.uuid, label: i.name, img: i.img }));
  };

  /** The character so far, for a feat's prerequisites: their level and what they already have. */
  const characterNow = () => {
    const clone = engine.clone;
    const held = heldIdentifiers(clone.items.values());
    return { level: Math.max(1, clone.system.details?.level ?? 0), held };
  };

  /** Feats that can be taken in place of an ability score increase. */
  const featOptions = async () => {
    const character = characterNow();
    const open = featsMatching(catalog.byType.feat, { type: "feat" }, character)
      .filter(f => (f.featSubtype !== "fightingStyle") && (f.identifier !== "ability-score-improvement"));
    const options = [];
    for ( const feat of open ) {
      // A feat already taken is only offered again if it says it can be.
      if ( character.held.has(feat.identifier) && !(await fromUuid(feat.uuid))?.system.prerequisites?.repeatable ) continue;
      options.push(optionFor(feat.uuid));
    }
    return options.sort((a, b) => a.label.localeCompare(b.label));
  };

  /** @type {import("./apply.mjs").Resolver} */
  const resolve = async (advancement, level) => {
    const type = advancement.constructor.typeName;
    const config = advancement.configuration;
    const item = advancement.item;
    const itemId = item._stats?.compendiumSource ?? item.flags?.dnd5e?.sourceId ?? item.name;
    // The engine runs species advancements while adding the class, so attribute by the item's own pick first.
    const owner = ownerByUuid.get(itemId) ?? source;
    const keyFor = suffix => `${owner}:${itemId}:${advancement.id}:${level}${suffix}`;
    // dnd5e fills an empty name with the type's default ("Item Choice"), so only a different name is the author's.
    const ownTitle = (advancement.name && (advancement.name !== advancement._defaultTitle)) ? advancement.name : "";
    const localize = game.i18n.localize.bind(game.i18n);
    const hostId = item.system.identifier || item.identifier;
    // Unnamed choices are named after the feature that carries them ("Fighting Style", "Primal Order").
    const base = { source: owner, itemName: item.name, hostId, title: ownTitle || item.name };

    switch ( type ) {
      case "ItemChoice": {
        const count = config.choices[level]?.count ?? 0;
        if ( !count ) return false;
        let listPending = false;
        const pool = config.pool.map(p => p.uuid);
        const title = ownTitle || item.name;
        let options;
        if ( config.type === "spell" ) {
          // An import's cantrip pick on the Fighting Style feature itself belongs to one of its options.
          if ( (String(config.restriction?.level) === "0") && /fighting style/i.test(item.name)
            && isStrayStyleCantrips({ name: item.name, optionsAskToo: await optionsAskForCantrips(item) }) ) return false;
          // A class' cantrips and spells belong to the spells step, not the class choices. A class that doesn't cast
          // has no spells step to take them, so those are reported.
          // The class itself or one of its features (the Bard's Spellcasting), but not a feat the class let them choose.
          const fromClass = levelUp && (["class", "subclass"].includes(item.type)
            || ((item.system.type?.value === "class") && !item.system.type?.subtype));
          // At level-up the spells step covers cantrips and ordinary new spells. A pick of one particular spell level
          // (Mystic Arcanum) is a choice of its own.
          const klassNow = engine.clone.items.find(i => i.type === "class");
          const ownList = spellListFor(klassNow?.system.identifier, klassNow?.subclass?.system.identifier);
          const covered = (!levelUp || !(Number(config.restriction?.level) >= 1))
            && coveredBySpellsStep(config.restriction?.list, ownList);
          if ( ((owner === "class") || fromClass) && covered ) {
            // The advancement can sit on a feature the class grants (the Bard's Spellcasting), so ask about the class itself.
            const klass = engine.clone.items.find(i => i.type === "class");
            if ( !(klass && isCaster(klass)) ) deferred.add(`${item.name}: ${ownTitle || advancement.name}`);
            return false;
          }
          // A generic feat open to several spell lists (Magic Initiate) takes one list for all its spells: the one its
          // source names ("Magic Initiate (Cleric)"), or else the player's choice.
          let restriction = config.restriction;
          const lists = Array.from(restriction?.list ?? []);
          if ( !pool.length && (lists.length > 1) ) {
            const ownerType = { background: "background", species: "race", class: "class" }[owner];
            const sourceItem = ownerType && engine.clone.items.find(i => i.type === ownerType);
            let list = grantedSpellList(sourceItem?.system.description?.value, item.name, lists);
            if ( !list ) {
              const listKey = `${owner}:${itemId}:list`;
              addSlot({ ...base, title: `${item.name}: ${localize("CHARWIZ.Naming.SpellList")}`, key: listKey, kind: "list", count: 1,
                options: lists.map(value => ({ value, label: dnd5e.registry.spellLists.forType(value)?.name ?? value })) });
              list = (selections[listKey] ?? []).find(v => lists.includes(v));
            }
            if ( list ) restriction = { ...restriction, list: [list] };
            else listPending = true;
          }
          options = pool.length ? pool.map(u => optionFor(u, title)) : spellOptions(restriction);
          if ( !options ) { deferred.add(`${item.name}: ${ownTitle || advancement.name}`); return false; }
        } else {
          // The pool is the class' own list (the Warlock's invocations are all in it) or, when empty, a search by
          // restriction. Either way, feats the character doesn't qualify for yet are left out.
          // Options a feat's text says you learn: whatever the world has of that kind that the character may take.
          if ( advancement.id === FEAT_PICK_ADVANCEMENT_ID ) {
            const pick = describedPick(item.system.description?.value);
            const now = characterNow();
            const owned = new Set(engine.clone.items.filter(i => (i.type === "feat") && (i.id !== item.id))
              .map(i => optionName(i.name).toLowerCase()));
            const klass = engine.clone.items.find(i => (i.type === "class") && (i.system.identifier === pick.className));
            let allowed = pickOptions(catalog.byType.feat, { ...pick, hasClass: !!klass,
              level: klass?.system.levels ?? now.level, held: now.held, owned, classNames: catalog.byType.class.map(c => c.name) });
            // Without the class, no prerequisite of any kind: Agonizing Blast's cantrip is only in its text.
            if ( !klass && (pick.subtype === "eldritchInvocation") ) {
              const texts = await Promise.all(allowed.map(async f => (await fromUuid(f.uuid))?.system.description?.value ?? ""));
              allowed = allowed.filter((f, i) => !/prerequisite\s*:/i.test(texts[i].replace(/<[^>]+>/g, " ")));
            }
            options = allowed.map(f => optionFor(f.uuid, title));
            const key = keyFor("");
            options = options.map(o => ({ ...o, label: optionName(o.label) }));
            addSlot({ ...base, key, kind: "item", count, options });
            const chosen = (selections[key] ?? []).filter(v => options.some(o => o.value === v));
            return chosen.length >= count ? { selected: chosen.slice(0, count) } : false;
          }
          let uuids = pool;
          let character = null;
          try { character = characterNow(); } catch(err) { console.warn("character-wizard | Could not read the character for prerequisites", err); }
          if ( !uuids.length ) {
            // The index already knows level and item requirements, which also covers lists too long to read one by one.
            const restriction = fightingStyleRestriction(config.restriction, catalog.byType.feat);
            const all = featsMatching(catalog.byType.feat, restriction);
            const fit = character ? featsMatching(catalog.byType.feat, restriction, character) : all;
            uuids = (fit.length ? fit : all).map(f => f.uuid);
          }
          try {
            if ( character ) uuids = await qualifying(uuids, character);
          } catch(err) {
            console.warn("character-wizard | Could not check feat prerequisites; offering every option", err);
          }
          options = uuids.map(u => optionFor(u, title));
        }
        // Magic Initiate and the like: "Intelligence, Wisdom, or Charisma is your spellcasting ability". One answer covers
        // every spell the feat grants, so the slot belongs to the feat, not to one of its advancements.
        let ability;
        const abilities = (config.type === "spell") ? Array.from(config.spell?.ability ?? []) : [];
        if ( abilities.length > 1 ) {
          const abilityKey = `${owner}:${itemId}:ability`;
          addSlot({ ...base, title: `${item.name}: ${localize("CHARWIZ.Naming.CastingAbility")}`, key: abilityKey, kind: "ability",
            count: 1, options: abilities.map(value => ({ value, label: CONFIG.DND5E.abilities[value]?.label ?? value })) });
          ability = (selections[abilityKey] ?? []).find(v => abilities.includes(v));
        }
        // The spells themselves wait for the list: choosing from every list at once would mix them.
        if ( listPending ) return false;
        const key = keyFor("");
        addSlot({ ...base, key, kind: "item", count, options });
        const chosen = (selections[key] ?? []).filter(v => options.some(o => o.value === v));
        if ( (abilities.length > 1) && !ability ) return false;
        return chosen.length >= count ? { selected: chosen.slice(0, count), ability } : false;
      }

      case "Trait": {
        const Trait = dnd5e.documents.Trait;
        const mode = config.mode ?? "default";

        // Expertise and weapon mastery build on proficiencies the character already has, so the system's own
        // filtering is right for them.
        if ( mode !== "default" ) {
          const { available } = await advancement.unfulfilledChoices();
          const grouped = groupTraitSlots(available.map(a => Array.from(a.choices.asSet())));
          const groups = grouped.groups.map(g => withoutBlocked(g, blocked));
          if ( !groups.length ) return null;
          const picked = [];
          let complete = true;
          groups.forEach((group, i) => {
            const key = keyFor(`:${i}`);
            const options = group.options.map(value => ({ value, label: Trait.keyLabel(value) || value }));
            addSlot({ ...base, title: ownTitle || localize(traitTitleKey(group.options, mode)), key, kind: "trait",
              count: group.count, options,
              ...((mode === "expertise") ? { hint: localize("CHARWIZ.Choices.ExpertiseHint") } : {}) });
            const chosen = (selections[key] ?? []).filter(v => group.options.includes(v)).slice(0, group.count);
            picked.push(...chosen);
            if ( chosen.length < group.count ) complete = false;
          });
          return complete ? { chosen: [...grouped.grants, ...picked] } : false;
        }

        // Proficiencies: what the character already has is greyed out, a duplicate grant or an exhausted choice
        // becomes "pick any other", and the rest is offered as the pool says.
        const held = (await advancement.actorSelected()).selected;
        const slotsIn = Array.from(config.grants ?? [], g => ({ type: "grant", full: [g] }));
        // An import can give one language where the feature's text says two; raise the choice to what the text states.
        const shortfall = languageShortfall({
          type: item.type, description: item.system.description?.value,
          traits: Array.from(item.advancement.byType.Trait ?? [], a => ({ id: a.id,
            choices: Array.from(a.configuration.choices ?? [], c => ({ count: c.count, pool: Array.from(c.pool ?? []) })) }))
        });
        const raised = (shortfall?.advancementId === advancement.id) ? shortfall : null;
        for ( const [idx, choice] of config.choices.entries() ) {
          const full = Array.from((await Trait.mixedChoices(choice.pool)).asSet());
          const total = (choice.count ?? 1) + ((raised?.index === idx) ? raised.extra : 0);
          for ( let n = 0; n < total; n++ ) slotsIn.push({ type: "choice", idx, full });
        }
        const everyKey = {};
        for ( const type of new Set(slotsIn.map(sl => String(sl.full[0] ?? "").split(":")[0]).filter(Boolean)) ) {
          const keys = Array.from((await Trait.choices(type, { prefixed: true })).asSet())
            .filter(k => k.includes(":") && !k.endsWith(":ALL"));
          // Leave out category keys such as "tool:art"; only the individual proficiencies are replacements.
          everyKey[type] = keys.filter(k => !keys.some(o => o.startsWith(`${k}:`)));
        }
        const { grants, groups } = traitGroups({ slots: slotsIn, anyKeys: type => everyKey[type] ?? [], held, blocked });
        const picked = [];
        let complete = true;
        for ( const group of groups ) {
          const key = keyFor(`:${group.id}`);
          const keys = group.options.map(o => o.value);
          // Something picked in an earlier group of this advancement (a tool from a short list, then "another of your
          // choice") can't be picked again, or two picks would become one proficiency.
          for ( const o of group.options ) if ( picked.includes(o.value) ) o.disabled = true;
          const options = group.options.map(o => ({
            value: o.value, disabled: o.disabled, label: traitOptionLabel(o.value, Trait.keyLabel(o.value) || o.value, hostId)
          }));
          const title = isDraconicAncestry(hostId, keys) ? localize("CHARWIZ.Naming.DraconicAncestry")
            : (group.id.startsWith("r:") ? game.i18n.format("CHARWIZ.Naming.AnotherOfKind", { kind: localize(traitTitleKey(keys, mode)) })
              : (ownTitle || localize(traitTitleKey(keys, mode))));
          addSlot({ ...base, title, key, kind: "trait", count: group.count, options,
            ...(raised ? { hint: game.i18n.format("CHARWIZ.Choices.LanguagesRaised", { name: item.name, count: raised.count }) } : {}) });
          const chosen = (selections[key] ?? [])
            .filter(v => group.options.some(o => (o.value === v) && !o.disabled)).slice(0, group.count);
          picked.push(...chosen);
          if ( chosen.length < group.count ) complete = false;
        }
        return complete ? { chosen: [...new Set([...grants, ...picked])] } : false;
      }

      case "ItemGrant": {
        const items = config.items ?? [];
        const optionalItems = items.filter(i => config.optional || i.optional);
        // Granted spells can ask which ability casts them (Magic Initiate: Intelligence, Wisdom or Charisma).
        const abilities = Array.from(config.spell?.ability ?? []);
        // At level-up, a species' spells keep the casting ability chosen when the character was made.
        let ability = (levelUp && abilities.includes(advancement.value?.ability)) ? advancement.value.ability : undefined;
        if ( (abilities.length > 1) && !ability ) {
          const abilityKey = `${owner}:${itemId}:ability`;
          const abilityOptions = abilities.map(value => ({ value, label: CONFIG.DND5E.abilities[value]?.label ?? value }));
          addSlot({ ...base, title: `${base.title}: ${localize("CHARWIZ.Naming.CastingAbility")}`, key: abilityKey,
            kind: "ability", count: 1, options: abilityOptions });
          ability = (selections[abilityKey] ?? []).find(v => abilities.includes(v));
          if ( !ability ) return false;
        }
        // With an ability chosen the system no longer grants the items by itself: `apply` takes only what it is given.
        if ( !optionalItems.length ) return ability ? { ability, selected: items.map(i => i.uuid) } : null;
        const key = keyFor("");
        const options = optionalItems.map(i => optionFor(i.uuid));
        addSlot({ ...base, key, kind: "optional-item", count: 0, max: options.length, options });
        const chosen = (selections[key] ?? []).filter(v => options.some(o => o.value === v));
        const required = items.filter(i => !optionalItems.includes(i)).map(i => i.uuid);
        return { selected: [...required, ...chosen], ability };
      }

      case "AbilityScoreImprovement": {
        // At level-up a class offers the increase or a feat instead.
        if ( levelUp && advancement.allowFeat ) {
          const improvementKey = keyFor(":improvement");
          addSlot({ ...base, title: ownTitle || localize("CHARWIZ.LevelUp.Improvement"), key: improvementKey, kind: "improvement",
            count: 1, options: ["asi", "feat"].map(value => ({ value, label: localize(`CHARWIZ.LevelUp.Improve.${value}`) })) });
          const [way] = selections[improvementKey] ?? [];
          if ( !way ) return false;
          if ( way === "feat" ) {
            const key = keyFor(":feat");
            addSlot({ ...base, title: localize("CHARWIZ.LevelUp.Feat"), key, kind: "item", count: 1,
              options: await featOptions() });
            const [uuid] = selections[key] ?? [];
            return uuid ? { type: "feat", uuid } : false;
          }
        }
        const fixed = Object.fromEntries(Object.entries(config.fixed ?? {}).filter(([, v]) => v));
        const hasFixed = Object.keys(fixed).length > 0;
        const improvable = Object.entries(CONFIG.DND5E.abilities).filter(([id]) => advancement.canImprove(id));

        // Tasha's: a 2014 species' fixed increases become points to spend on any abilities, up to the largest single
        // increase on one. The control starts on the standard increases, so doing nothing keeps them. A species that
        // only has points to spend (Centaur: +2/+1 or +1/+1/+1) already works this way, so it keeps its own control.
        if ( tashas && hasFixed && (item.type === "race") && (item.system.source?.rules !== "2024") ) {
          const { total, cap, defaults } = standardPoints({ fixed, points: config.points });
          const key = keyFor("");
          const options = improvable.map(([value, a]) => ({ value, label: a.label }));
          addSlot({ ...base, title: ownTitle || localize("CHARWIZ.Naming.AbilityScoreIncrease"), key, kind: "asi",
            count: total, cap, defaultSelection: defaults, options });
          const chosen = selections[key] ?? [];
          if ( chosen.length < total ) return false;
          return { type: "asi", assignments: tally(chosen) };
        }

        // Fixed increases (2014 species) apply as they are. The system's own manager does this with `initial: true`.
        if ( !config.points ) return hasFixed ? { type: "asi", assignments: fixed } : null;

        // Spendable points (2024 backgrounds) are a choice.
        const locked = Array.from(config.locked ?? []);
        const options = improvable.filter(([id]) => !locked.includes(id)).map(([value, a]) => ({ value, label: a.label }));
        const key = keyFor("");
        addSlot({ ...base, key, kind: "asi", count: config.points, cap: config.cap ?? config.points, options });
        const chosen = selections[key] ?? [];
        if ( chosen.length < config.points ) return false;
        const assignments = tally(chosen);
        for ( const [id, bonus] of Object.entries(fixed) ) assignments[id] = (assignments[id] ?? 0) + bonus;
        return { type: "asi", assignments };
      }

      case "Size": {
        const sizes = Array.from(config.sizes ?? []);
        if ( sizes.length < 2 ) return null;
        const key = keyFor("");
        const options = sizes.map(value => ({ value, label: CONFIG.DND5E.actorSizes[value]?.label ?? value }));
        addSlot({ ...base, title: ownTitle || localize("CHARWIZ.Naming.Size"), key, kind: "size", count: 1, options });
        const chosen = (selections[key] ?? []).find(v => sizes.includes(v));
        return chosen ? { size: chosen } : false;
      }

      case "HitPoints": return { [level]: levelUp ? levelUp.hitPoints : (level === 1 ? "max" : "avg") };
      case "ScaleValue": return null;

      case "Subclass": {
        // The catalog already applies the world's rules and the GM's blocked subclasses.
        const options = subclassesFor(catalog, item.system.identifier || item.identifier)
          .map(e => ({ value: e.uuid, uuid: e.uuid, label: e.name, img: e.img }));
        const key = keyFor("");
        addSlot({ ...base, title: ownTitle || localize("CHARWIZ.Naming.Subclass"), key, kind: "subclass", count: 1, options });
        const chosen = (selections[key] ?? []).find(v => options.some(o => o.value === v));
        return chosen ? { uuid: chosen } : false;
      }

      default:
        deferred.add(`${item.name}: ${ownTitle || advancement.name}`);
        return false;
    }
  };

  /** Artificer infusions the character should know by now and doesn't: nothing on the imported class asks for them. */
  const addInfusions = async () => {
    const clone = engine.clone;
    const cls = clone.items.get(levelUp.classId);
    const feature = clone.items.find(i => (i.type === "feat") && describedInfusions(i.system.description?.value));
    if ( !cls || !feature ) return;
    const known = await tableColumn(cls, INFUSIONS_COLUMN) || describedInfusions(feature.system.description.value);
    const owned = clone.items.filter(i => (i.type === "feat") && (i.system.type?.subtype === INFUSION_SUBTYPE));
    const need = known - owned.length;
    if ( need <= 0 ) return;
    const options = infusionOptions(catalog.byType.feat, {
      level: cls.system.levels, owned: new Set(owned.map(i => optionName(i.name).toLowerCase()))
    }).map(f => ({ ...optionFor(f.uuid), label: optionName(f.name) }));
    const key = "level:infusions";
    const title = game.i18n.localize("CHARWIZ.Naming.Infusions");
    addSlot({ source: "level", itemName: feature.name, hostId: cls.system.identifier, title, key, kind: "item",
      count: need, options });
    const chosen = (selections[key] ?? []).filter(v => options.some(o => o.value === v)).slice(0, need);
    const items = [];
    for ( const uuid of chosen ) {
      const document = await fromUuid(uuid);
      if ( !document ) continue;
      const data = document.toObject();
      data._id = foundry.utils.randomID();
      foundry.utils.setProperty(data, "flags.dnd5e.sourceId", uuid);
      foundry.utils.setProperty(data, "_stats.compendiumSource", uuid);
      items.push(data);
    }
    if ( items.length ) clone.updateSource({ items });
  };

  const target = actor ?? new Actor.implementation({ name: "Character Wizard", type: "character" });
  const engine = new HeadlessAdvancer(target, { resolve });
  // Base scores go in before any advancement, so the increases they add (and the cap of 20) work on them.
  const baseScores = Object.fromEntries(Object.entries(abilities).filter(([id, v]) => Number.isInteger(v) && (id in CONFIG.DND5E.abilities)));
  if ( Object.keys(baseScores).length ) {
    engine.clone.updateSource({ system: { abilities: Object.fromEntries(Object.entries(baseScores).map(([id, value]) => [id, { value }])) } });
  }
  if ( levelUp ) await engine.raiseLevel(levelUp.classId);
  // In the wizard's step order, so a later step sees what an earlier one gave (and greys it out).
  for ( const step of order ) {
    const pick = picks[step];
    if ( !pick ) continue;
    const document = await fromUuid(pick.uuid);
    if ( !document ) continue;
    source = step;
    // An import's background can have an empty feat grant while its description names the feat.
    const featUuid = (document.type === "background")
      ? featUuidNamed(catalog.byType.feat ?? [], describedFeatName(document.system.description?.value)) : null;
    await engine.addItem(document, { levels: 1, featUuid });
  }
  if ( levelUp ) await addInfusions();
  // The spells step: what the class picks, worked out from the finished clone (slots, ability scores, what's held).
  const spellChoices = await (levelUp ? levelSpellSlots({ clone: engine.clone, classId: levelUp.classId, selections, ruleset })
    : spellSlots({ clone: engine.clone, selections, ruleset }));
  for ( const slot of spellChoices ) addSlot(slot);
  // Anything the engine had to skip for lack of input would otherwise vanish without a trace.
  for ( const u of engine.unresolved ) deferred.add(`${u.item}: ${u.title}`);
  const finals = Object.fromEntries(Object.keys(CONFIG.DND5E.abilities)
    .map(id => [id, engine.clone.system._source.abilities?.[id]?.value]));
  return { slots: [...slots.values()], deferred: [...deferred], engine, finals };
}
