/** Pure rules for when the wizard's hat button offers creation or level-up, and what level-up can't do yet. */

export const MAX_LEVEL = 20;

/**
 * What the hat button on a character sheet should do.
 * @param {object} state
 * @param {number} state.level        Character level (0 for a character with no class).
 * @param {number} [state.xp]         Experience points the character has.
 * @param {number} [state.nextXp]     Experience points the next level needs.
 * @param {boolean} state.milestone   No XP to check: the GM uses milestone levelling.
 * @param {boolean} state.unlocked    The sheet is in edit mode.
 * @returns {"create"|"levelup"|null}  Null for no button.
 */
export function hatAction({ level, xp = 0, nextXp = Infinity, milestone, unlocked }) {
  if ( !level ) return unlocked ? "create" : null;
  if ( level >= MAX_LEVEL ) return null;
  // Without XP there is nothing to say a level is due, so the button only shows on an unlocked sheet.
  if ( milestone ) return unlocked ? "levelup" : null;
  return (Number.isFinite(nextXp) && (xp >= nextXp)) ? "levelup" : null;
}

/**
 * Why a character can't be levelled by the wizard yet.
 * @param {{ rules?: string }[]} classes  The character's classes, with the rules version of each.
 * @param {string} worldRules             "2014" or "2024". A class from the other edition can't be levelled here, since
 *   the choices offered come from the world's rules.
 * @returns {"noClass"|"multiclass"|"rules"|null}
 */
export function levelUpBlocker(classes, worldRules) {
  if ( !classes.length ) return "noClass";
  if ( classes.length > 1 ) return "multiclass";
  if ( (classes[0].rules || worldRules) !== worldRules ) return "rules";
  return null;
}
