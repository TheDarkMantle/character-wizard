/**
 * Pure: a feat whose text raises an ability ("Increase your Strength or Dexterity by 1") but whose data has no increase.
 * Several imported feats are like this; the other edition's copy of the same feat often has it.
 */

/** The id of the added advancement, the same on every rebuild so a selection keeps its place. */
export const FEAT_ABILITY_ADVANCEMENT_ID = "cwFeatAbility001";

const ABILITIES = { strength: "str", dexterity: "dex", constitution: "con", intelligence: "int", wisdom: "wis", charisma: "cha" };

const NAME = `(?:${Object.keys(ABILITIES).join("|")})`;

const INCREASE = new RegExp(`\\bincrease your (${NAME}(?:(?: score)?(?:, or |, | or )${NAME})*)(?: score)? by 1\\b`, "i");

/** The abilities a text lets you raise by 1, as ids; empty for any other wording. */
export function describedAbilities(html) {
  const text = String(html ?? "").replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").replace(/\s+/g, " ");
  const list = text.match(INCREASE)?.[1].toLowerCase() ?? "";
  return Object.entries(ABILITIES).filter(([name]) => list.includes(name)).map(([, id]) => id);
}

/**
 * The increase to add to a feat whose text gives one its data lacks. One ability is simply raised; of several, the
 * player picks one.
 * @param {object} item
 * @param {string} item.type          Item type.
 * @param {string} item.featType      `system.type.value`.
 * @param {string} item.description
 * @param {boolean} item.hasIncrease  It already has an ability score advancement of its own.
 * @returns {object|null}  Advancement source data.
 */
export function featAbilityAdvancement({ type, featType, description, hasIncrease }) {
  if ( (type !== "feat") || (featType !== "feat") || hasIncrease ) return null;
  const abilities = describedAbilities(description);
  if ( !abilities.length ) return null;
  const single = abilities.length === 1;
  return {
    _id: FEAT_ABILITY_ADVANCEMENT_ID, type: "AbilityScoreImprovement", level: 0, name: "", hint: "",
    configuration: {
      cap: 1, max: 20, recommendation: null, points: single ? 0 : 1, fixed: single ? { [abilities[0]]: 1 } : {},
      locked: single ? [] : Object.values(ABILITIES).filter(id => !abilities.includes(id))
    },
    value: {}
  };
}
