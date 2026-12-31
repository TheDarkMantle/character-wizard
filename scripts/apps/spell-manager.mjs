import { TEMPLATE_PATH } from "../constants.mjs";
import { spellProgress, spellRows } from "../spells/manage.mjs";
import { describeOption } from "./choice-view.mjs";

const { ApplicationV2, HandlebarsApplicationMixin } = foundry.applications.api;

/**
 * Where the class's spells are picked: one long list by level on the left, the highlighted spell on the right. The window
 * that opened it (creation or level-up) keeps the selections.
 */
export default class SpellManager extends HandlebarsApplicationMixin(ApplicationV2) {
  static DEFAULT_OPTIONS = {
    classes: ["charwiz", "charwiz-spells"],
    window: { title: "CHARWIZ.Spells.Manage", icon: "fa-solid fa-wand-sparkles", resizable: true },
    position: { width: 820, height: 720 },
    actions: {
      toggle: SpellManager.#onToggle,
      inspect: SpellManager.#onInspect,
      level: SpellManager.#onLevel,
      done: SpellManager.#onDone
    }
  };

  static PARTS = {
    body: { template: `${TEMPLATE_PATH}/spells/manager.hbs`, scrollable: [".charwiz-spell-list", ".charwiz-preview"] }
  };

  /**
   * @param {object} options
   * @param {object} options.host
   * @param {() => object[]} options.host.slots  The spell slots as they are now.
   * @param {() => Record<string, string[]>} options.host.selections
   * @param {(slotKey: string, value: string) => Promise<void>} options.host.toggle
   */
  constructor({ host, ...options }) {
    super(options);
    this.host = host;
    this.inspected = null;
    this.descriptions = new Map();
    /** Spell levels the player has switched off. */
    this.hidden = new Set();
  }

  /** @override */
  async _prepareContext(options) {
    const context = await super._prepareContext(options);
    const slots = this.host.slots();
    const selections = this.host.selections();
    const groups = spellRows(slots, selections);
    const label = level => level ? game.i18n.format("CHARWIZ.Spells.Level", { level }) : game.i18n.localize("CHARWIZ.Spells.Cantrips");
    // A Wizard's rows have two ticks, so each says which it is.
    const named = slots.some(s => ["book", "prepared"].includes(s.spell.role));

    return {
      ...context,
      progress: spellProgress(slots, selections),
      levels: groups.map(g => ({ level: g.level, label: label(g.level), active: !this.hidden.has(g.level) })),
      named,
      groups: groups.filter(g => !this.hidden.has(g.level)).map(g => ({
        label: label(g.level),
        rows: g.rows.map(row => {
          const marks = row.marks.map(m => ({ ...m, value: row.value, name: row.name }));
          // A Wizard reads "Known" before the name and "Prepared" after it; cantrips are always prepared.
          const prepared = marks.find(m => m.role === "prepared");
          return {
            ...row,
            inspected: row.value === this.inspected,
            known: row.known,
            marks: marks.filter(m => m.role !== "prepared"),
            prepared: (named && (g.level > 0)) ? (prepared ?? { disabled: true, name: row.name }) : null
          };
        })
      })),
      info: this.inspected ? await describeOption({ kind: "item", value: this.inspected }, this.descriptions) : null
    };
  }

  static async #onToggle(event, target) {
    const { slot, value } = target.dataset;
    this.inspected = value;
    await this.host.toggle(slot, value);
    await this.render();
  }

  static async #onInspect(event, target) {
    this.inspected = target.dataset.value;
    await this.render();
  }

  static async #onLevel(event, target) {
    const level = Number(target.dataset.level);
    if ( !this.hidden.delete(level) ) this.hidden.add(level);
    await this.render();
  }

  static async #onDone() {
    await this.close();
  }
}
