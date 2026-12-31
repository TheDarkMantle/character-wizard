import { MODULE_ID, TEMPLATE_PATH } from "../constants.mjs";
import { HeadlessAdvancer } from "../advancement/apply.mjs";

const { ApplicationV2, HandlebarsApplicationMixin } = foundry.applications.api;

/** Flag holding a hit point roll that has been made but not yet used, so reopening the window can't reroll it. */
const ROLL_FLAG = "hpRoll";

/**
 * Raise a character's class by one level. This first version handles hit points and whatever the level grants by
 * itself; a level that asks for a choice can't be taken here yet.
 */
export default class LevelUp extends HandlebarsApplicationMixin(ApplicationV2) {
  static DEFAULT_OPTIONS = {
    classes: ["charwiz", "charwiz-levelup"],
    window: { title: "CHARWIZ.LevelUp.Title", icon: "fa-solid fa-hat-wizard", resizable: true },
    position: { width: 460, height: "auto" },
    actions: {
      roll: LevelUp.#onRoll,
      confirm: LevelUp.#onConfirm
    }
  };

  static PARTS = {
    body: { template: `${TEMPLATE_PATH}/level-up/body.hbs` }
  };

  constructor({ actor, ...options }) {
    super({ id: `charwiz-levelup-${actor.id}`, ...options });
    this.actor = actor;
    this.classId = actor.itemTypes.class[0].id;
    this.method = "avg";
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
    const rolled = this.#rolled;
    const hp = rolled ?? "avg";
    const engine = new HeadlessAdvancer(this.actor, {
      resolve: (advancement, level) => {
        if ( advancement.constructor.typeName === "HitPoints" ) return { [level]: hp };
        // A level that only allows swapping an earlier pick has nothing that must be chosen.
        if ( (advancement.constructor.typeName === "ItemChoice") && !advancement.configuration.choices?.[level]?.count ) {
          return false;
        }
        return null;
      }
    });
    await engine.raiseLevel(this.classId);
    return engine;
  }

  /** @override */
  async _prepareContext(options) {
    const context = await super._prepareContext(options);
    const die = this.#die;
    const rolled = this.#rolled;
    const engine = await this.#build();
    const gained = engine.clone.items.filter(i => !this.actor.items.has(i.id))
      .map(i => ({ name: i.name, img: i.img }));
    const missing = engine.unresolved.map(u => `${u.item}: ${u.title}`);
    return {
      ...context,
      name: this.actor.name,
      className: this.classItem.name,
      from: this.classItem.system.levels,
      to: this.newLevel,
      die,
      average: die ? (die / 2) + 1 : 0,
      rolled,
      hpBefore: this.actor.system.attributes.hp.max,
      hpAfter: engine.clone.system.attributes.hp.max,
      gained,
      missing,
      spellcaster: !["", "none", undefined].includes(this.classItem.system.spellcasting?.progression),
      blocked: missing.length > 0
    };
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
    await this.render();
  }

  static async #onConfirm(event, target) {
    target.disabled = true;
    try {
      // Build again from the actor as it is now, so damage or items changed while the window was open are kept.
      const engine = await this.#build();
      if ( engine.unresolved.length ) return this.render();
      const level = this.newLevel;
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
