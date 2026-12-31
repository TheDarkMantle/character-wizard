/**
 * Pure: how many spell slots a character should have left after the wizard builds or levels it. The system leaves a new
 * class's slots at zero until a long rest, so a new caster couldn't cast anything.
 */

/**
 * @param {Record<string, {max?: number}>} after   `system.spells` once the class is applied.
 * @param {Record<string, {value?: number, max?: number}>|null} [before]  The actor's slots before a level-up; null for a
 *   new character, which starts with every slot.
 * @returns {Record<string, number>}  Update data: `system.spells.<key>.value` for each kind of slot the character has.
 *   At level-up, spent slots stay spent and newly gained ones are added.
 */
export function slotValues(after = {}, before = null) {
  const updates = {};
  for ( const [key, slot] of Object.entries(after) ) {
    const max = Number(slot?.max) || 0;
    if ( !max ) continue;
    const gained = before ? Math.max(0, max - (Number(before[key]?.max) || 0)) : max;
    const left = before ? Number(before[key]?.value) || 0 : 0;
    updates[`system.spells.${key}.value`] = Math.min(max, left + gained);
  }
  return updates;
}
