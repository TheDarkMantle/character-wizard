import { MODULE_ID, TEMPLATE_PATH } from "../constants.mjs";
import { runPicks } from "../advancement/simulate.mjs";
import { adjustPoints, picksRemaining, pruneSelections, toggleSelection } from "../advancement/slots.mjs";
import { worldRules } from "../content/catalog.mjs";
import { blockedLanguageKeys } from "../content/languages.mjs";
import { isCaster, spellItems } from "../spells/builder.mjs";
import { SUBCLASS_SPELL_LISTS } from "../spells/plan.mjs";
import { slotValues } from "../spells/refill.mjs";
import { getSetting } from "../settings.mjs";
import { describeOption, openItemSheet, prepareSlot } from "./choice-view.mjs";
import SpellManager from "./spell-manager.mjs";
import { spellProgress, toggleSpell } from "../spells/manage.mjs";

const { ApplicationV2, HandlebarsApplicationMixin } = foundry.applications.api;

/** Flag holding a hit point roll that has been made but not yet used, so reopening the window can't reroll it. */
const ROLL_FLAG = "hpRoll";

/**
 * Raise a character's class by one level: hit points, what the level grants, the choices it asks for and new spells.
 */
export default class LevelUp extends HandlebarsApplicationMixin(ApplicationV2) {
  static DEFAULT_OPTIONS = {
    classes: ["charwiz", "charwiz-levelup"],
    window: { title: "CHARWIZ.LevelUp.Title", icon: "fa-solid fa-hat-wizard", resizable: true },
    position: { width: 860, height: 720 },
    actions: {
      toggle: LevelUp.#onToggle,
      inspect: LevelUp.#onInspect,
      adjust: LevelUp.#onAdjust,
      roll: LevelUp.#onRoll,
      manageSpells: LevelUp.#onManageSpells,
      openItem: LevelUp.#onOpenItem,
      confirm: LevelUp.#onConfirm
    }
  };

  static PARTS = {
    body: {
      templates: [`${TEMPLATE_PATH}/shared/choices.hbs`, `${TEMPLATE_PATH}/shared/spell-summary.hbs`], template: `${TEMPLATE_PATH}/level-up/body.hbs`,
      scrollable: [".charwiz-levelup-body", ".charwiz-slots", ".charwiz-preview"]
    }
  };

  constructor({ actor, ...options }) {
    super({ id: `charwiz-levelup-${actor.id}`, ...options });
    this.actor = actor;
    this.classId = actor.itemTypes.class[0].id;
    /** Chosen option values by slot key. */
    this.selections = {};
    /** Slots the player has changed, so a starting selection isn't put back. */
    this.touched = new Set();
    this.inspected = null;
    this.descriptions = new Map();
    /** The last simulation of the new level, or null when it has to be run again. */
    this.result = null;
    this.catalogData = null;
  }

  get classItem() {
    return this.actor.items.get(this.classId);
  }

  /** The class level about to be gained. */
  get newLevel() {
    return this.classItem.system.levels + 1;
  }

  /** The hit die's size, or 0 for a class with no hit points advancement. */
  get #die() {
    if ( !this.classItem.advancement.byType.HitPoints?.length ) return 0;
    return Number(String(this.classItem.system.hd?.denomination ?? "").slice(1)) || 0;
  }

  /** The roll already made for this level, if any. */
  get #rolled() {
    const roll = this.actor.getFlag(MODULE_ID, ROLL_FLAG);
    return (roll?.classId === this.classId) && (roll.level === this.newLevel) ? roll.value : null;
  }

  /** Build the new level on a copy of the actor. Nothing is written. */
  async #build() {
    this.catalogData ??= await game.modules.get(MODULE_ID).api.catalog.build();
    return runPicks({
      actor: this.actor, picks: {}, selections: this.selections, catalog: this.catalogData,
      blocked: blockedLanguageKeys(getSetting("blockedLanguages")),
      ruleset: { rules: worldRules(), untagged: getSetting("untaggedContent") },
      levelUp: { classId: this.classId, hitPoints: this.#rolled ?? "avg" }
    });
  }

  /**
   * Simulate until the selections settle: ones that no longer fit are dropped, and a choice can grant a feature with
   * choices of its own.
   */
  async #refresh() {
    for ( let pass = 0; pass < 4; pass++ ) {
      const result = await this.#build();
      // A slot that starts with something ticked (the spells already known) begins that way.
      let started = false;
      for ( const slot of result.slots ) {
        if ( slot.defaultSelection && !this.touched.has(slot.key) && (this.selections[slot.key] === undefined) ) {
          this.selections[slot.key] = [...slot.defaultSelection];
          started = true;
        }
      }
      const pruned = pruneSelections(result.slots, this.selections);
      const changed = started || JSON.stringify(Object.entries(pruned).sort()) !== JSON.stringify(Object.entries(this.selections).sort());
      this.selections = pruned;
      this.result = result;
      if ( !changed ) break;
    }
  }

  /** What the player has to watch or add by hand when picking spells. */
  #spellNotes(clone) {
    const cls = clone.items.get(this.classId);
    const subclass = cls.subclass;
    const old = worldRules() === "2014";
    // A 2014 Bard's Magical Secrets may come from any class, and the list offered here is the Bard's.
    const secrets = old && (cls.system.identifier === "bard") && [10, 14, 18].includes(cls.system.levels);
    const notes = secrets ? ["CHARWIZ.LevelUp.MagicalSecrets"] : [];
    if ( !subclass || !isCaster(cls) || (cls.system.spellcasting?.progression !== "none") ) return notes;
    const id = subclass.system.identifier || subclass.identifier;
    if ( !SUBCLASS_SPELL_LISTS[id] ) return ["CHARWIZ.LevelUp.Spells"];
    // 2014 limits most of these two subclasses' spells to two schools; the whole list is offered.
    if ( old ) notes.push(`CHARWIZ.LevelUp.Schools.${id}`);
    // The Arcane Trickster also gets Mage Hand, which the imported data doesn't grant.
    const hasMageHand = clone.items.some(i => (i.type === "spell") && (i.name.toLowerCase() === "mage hand"));
    if ( (id === "arcane-trickster") && !hasMageHand ) notes.push("CHARWIZ.LevelUp.MageHand");
    return notes;
  }

  /** @override */
  async _prepareContext(options) {
    const context = await super._prepareContext(options);
    if ( !this.result ) await this.#refresh();
    const { slots, deferred, engine } = this.result;
    const die = this.#die;
    const rolled = this.#rolled;
    const gained = engine.clone.items.filter(i => !this.actor.items.has(i.id))
      .map(i => ({ id: i.id, uuid: i._stats?.compendiumSource ?? i.flags.dnd5e?.sourceId ?? "", name: i.name, img: i.img }));
    const unhandled = [...engine.unresolved.map(u => `${u.item}: ${u.title}`), ...deferred];

    let info = null;
    const slot = this.inspected && slots.find(s => s.key === this.inspected.slotKey);
    if ( slot ) {
      const description = await describeOption(this.inspected, this.descriptions);
      info = description && {
        ...description,
        canChoose: (slot.kind !== "asi") && !slot.options.find(o => o.value === this.inspected.value)?.disabled,
        slotKey: slot.key,
        value: this.inspected.value,
        selected: (this.selections[slot.key] ?? []).includes(this.inspected.value)
      };
    }

    return {
      ...context,
      name: this.actor.name,
      className: this.classItem.name,
      itemName: this.classItem.name,
      from: this.classItem.system.levels,
      to: this.newLevel,
      die,
      average: die ? (die / 2) + 1 : 0,
      rolled,
      hpBefore: this.actor.system.attributes.hp.max,
      hpAfter: engine.clone.system.attributes.hp.max,
      gained,
      // Spells are picked in their own window.
      hasSlots: slots.some(s => s.source !== "spells"),
      slots: slots.filter(s => s.source !== "spells").map(s => prepareSlot(s, this.selections, this.inspected)),
      spellPicks: spellProgress(slots.filter(s => s.source === "spells"), this.selections),
      info,
      unhandled,
      spellNotes: this.#spellNotes(engine.clone),
      remaining: picksRemaining(slots, this.selections),
      blocked: (picksRemaining(slots, this.selections) > 0) || (engine.unresolved.length > 0)
    };
  }

  /** Change a selection, work out the level again, and show it. */
  async #select(slot, value, chosen) {
    this.selections[slot.key] = chosen;
    this.inspected = { slotKey: slot.key, kind: slot.kind, value };
    await this.#refresh();
    await this.render();
  }

  static async #onManageSpells() {
    this.spellManager ??= new SpellManager({
      id: `${this.id}-spells`,
      host: {
        slots: () => this.result.slots.filter(s => s.source === "spells"),
        selections: () => this.selections,
        toggle: async (key, value) => {
          const slot = this.result.slots.find(s => s.key === key);
          if ( !slot ) return;
          this.touched.add(key);
          this.selections[key] = toggleSpell(slot, this.selections, value);
          await this.#refresh();
          await this.render();
        }
      }
    });
    await this.spellManager.render({ force: true });
  }

  /** @override */
  async close(options) {
    await this.spellManager?.close();
    return super.close(options);
  }

  static async #onOpenItem(event, target) {
    const { uuid, id } = target.dataset;
    await openItemSheet(uuid, this.result?.engine.clone.items.get(id));
  }

  static async #onToggle(event, target) {
    const slot = this.result.slots.find(s => s.key === target.dataset.slot);
    const { value } = target.dataset;
    if ( !slot || slot.options.find(o => o.value === value)?.disabled ) return;
    await this.#select(slot, value, toggleSelection(slot, this.selections, value));
  }

  static async #onAdjust(event, target) {
    const slot = this.result.slots.find(s => s.key === target.dataset.slot);
    const { value, delta } = target.dataset;
    if ( slot ) await this.#select(slot, value, adjustPoints(slot, this.selections, value, Number(delta)));
  }

  /** Show an option's description without choosing it. */
  static async #onInspect(event, target) {
    const slot = this.result.slots.find(s => s.key === target.dataset.slot);
    if ( !slot ) return;
    this.inspected = { slotKey: slot.key, kind: slot.kind, value: target.dataset.value };
    await this.render();
  }

  /** Roll the hit die once, show it in chat, and remember it. */
  static async #onRoll() {
    const die = this.#die;
    if ( !die || (this.#rolled !== null) ) return;
    const roll = await new Roll(`1d${die}`).evaluate();
    await roll.toMessage({
      speaker: ChatMessage.getSpeaker({ actor: this.actor }),
      flavor: game.i18n.format("CHARWIZ.LevelUp.RollFlavor", { class: this.classItem.name, level: this.newLevel })
    });
    await this.actor.setFlag(MODULE_ID, ROLL_FLAG, { classId: this.classId, level: this.newLevel, value: roll.total });
    this.result = null;
    await this.render();
  }

  static async #onConfirm(event, target) {
    target.disabled = true;
    try {
      // Build again from the actor as it is now, so damage or items changed while the window was open are kept.
      const { engine, slots } = await this.#build();
      if ( engine.unresolved.length || picksRemaining(slots, this.selections) ) {
        this.result = null;
        return this.render();
      }
      const level = this.newLevel;
      const spellSlots = slots.filter(s => s.source === "spells");
      // Old spells still ticked are already on the sheet; ones unticked come off it.
      const added = {};
      for ( const slot of spellSlots ) {
        const chosen = this.selections[slot.key] ?? [];
        const old = new Set(slot.swaps ? slot.current.map(c => c.value) : []);
        added[slot.key] = chosen.filter(v => !old.has(v));
        for ( const value of old ) {
          if ( !chosen.includes(value) ) engine.clone.items.delete(value.split(".").pop());
        }
      }
      const spells = await spellItems(spellSlots, added);
      if ( spells.length ) engine.clone.updateSource({ items: spells });
      // A Wizard can prepare a spell that was already in the book.
      for ( const slot of spellSlots.filter(s => s.spell.role === "prepared") ) {
        for ( const uuid of this.selections[slot.key] ?? [] ) {
          // An item on this actor: its id ends the UUID. A newly picked spell has no match and is already prepared.
          engine.clone.items.get(uuid.split(".").pop())?.updateSource({ "system.prepared": 1 });
        }
      }
      // Newly gained spell slots are ready to use; spent ones stay spent.
      engine.clone.reset();
      engine.clone.updateSource(slotValues(engine.clone.system.spells, this.actor.system.spells));
      await engine.commit();
      await this.actor.unsetFlag(MODULE_ID, ROLL_FLAG);
      ui.notifications.info(game.i18n.format("CHARWIZ.LevelUp.Done", { name: this.actor.name, level }));
      await this.close();
    } catch(err) {
      console.error(`${MODULE_ID} | Could not level up`, err);
      ui.notifications.error("CHARWIZ.LevelUp.Failed", { localize: true });
      target.disabled = false;
    }
  }
}
