/**
 * Pure rule for the cantrip pick an import hangs on the Fighting Style feature itself. The D&D Beyond 2014 Ranger and
 * Paladin ask for two cantrips whichever style is chosen, although only Druidic Warrior and Blessed Warrior give them, and
 * those two options carry the pick themselves.
 */

/**
 * Should a feature's cantrip choice be skipped?
 * @param {object} input
 * @param {string} input.name                The feature's name.
 * @param {boolean} input.optionsAskToo      One of the styles the same feature offers has its own cantrip pick.
 * @returns {boolean}
 */
export function isStrayStyleCantrips({ name, optionsAskToo }) {
  // "Fighting Style Options" only announces that more styles exist; its cantrip pick belongs to one of them.
  return optionsAskToo || /^fighting style options$/i.test(String(name).trim());
}
