/** Pure helpers for the Manage Spells window: one list of spells by level, built from the class's spell slots. */

import { toggleSelection } from "../advancement/slots.mjs";

/** How many of the spells a slot started with are no longer ticked. */
export function removedCount(slot, chosen = []) {
  return (slot.current ?? []).filter(c => !chosen.includes(c.value)).length;
}

/** The spells a slot shows as fixed: all the character has, unless the slot lets some be replaced. */
const lockedOf = slot => (slot.swaps ? [] : (slot.current ?? []));

/**
 * Tick or untick a spell, refusing to remove more of the old ones than the level allows.
 * @returns {string[]}  The slot's new selection.
 */
export function toggleSpell(slot, selections, value) {
  const next = toggleSelection(slot, selections, value);
  if ( slot.swaps && (removedCount(slot, next) > slot.swaps) ) return selections[slot.key] ?? [];
  return next;
}

/**
 * The spells on offer, merged across the slots and grouped by spell level. A spell can carry more than one mark: a Wizard
 * writes it into the spellbook and prepares it separately.
 * @param {object[]} slots  The spell slots: `{ key, spell: { role }, options, current? }`.
 * @param {Record<string, string[]>} selections
 * @returns {{ level: number, rows: object[] }[]}  Each row: `{ value, name, img, known, marks }`; each mark
 *   `{ role, slotKey, checked, locked, disabled }`. A locked mark is a spell the character already has and keeps.
 */
export function spellRows(slots, selections = {}) {
  const rows = new Map();
  const rowFor = entry => {
    let row = rows.get(entry.value);
    if ( !row ) {
      row = { value: entry.value, name: entry.label, img: entry.img, level: entry.level ?? 0, known: false, marks: [] };
      rows.set(entry.value, row);
    }
    return row;
  };
  const lower = s => String(s).toLowerCase();

  // What the character already has goes in first, ticked and fixed.
  for ( const slot of slots ) {
    for ( const entry of lockedOf(slot) ) {
      rowFor(entry).marks.push({ role: slot.spell.role, slotKey: slot.key, checked: true, locked: true, disabled: true });
    }
  }
  const owned = new Set([...rows.values()].map(r => lower(r.name)));

  for ( const slot of slots ) {
    const chosen = new Set(selections[slot.key] ?? []);
    const full = chosen.size >= slot.count;
    const old = new Set((slot.current ?? []).map(c => c.value));
    // Once the allowed number of old spells is unticked, the rest of them stay.
    const spent = !!slot.swaps && (removedCount(slot, [...chosen]) >= slot.swaps);
    for ( const option of slot.options ) {
      // A copy of a spell already listed as the character's own isn't listed again.
      if ( !rows.has(option.value) && owned.has(lower(option.label)) ) continue;
      const row = rowFor(option);
      const checked = chosen.has(option.value);
      if ( option.disabled ) row.known = true;
      // With one pick, choosing another moves the tick; with several, the rest wait until one is unticked.
      row.marks.push({ role: slot.spell.role, slotKey: slot.key, checked, locked: false,
        disabled: !!option.disabled || (!checked && full && (slot.count > 1)) || (checked && spent && old.has(option.value)) });
    }
  }

  const levels = new Map();
  for ( const row of rows.values() ) {
    if ( !levels.has(row.level) ) levels.set(row.level, []);
    levels.get(row.level).push(row);
  }
  return [...levels].sort((a, b) => a[0] - b[0])
    .map(([level, list]) => ({ level, rows: list.sort((a, b) => String(a.name).localeCompare(String(b.name))) }));
}

/**
 * How far each pick has got, counted against everything the level allows, not only what is new.
 * @returns {{ key: string, role: string, title: string, picked: number, count: number, names: string[],
 *   complete: boolean, swaps: number, removed: number }[]}
 */
export function spellProgress(slots, selections = {}) {
  return slots.map(slot => {
    const chosen = selections[slot.key] ?? [];
    const locked = lockedOf(slot).length;
    return {
      key: slot.key, role: slot.spell?.role, title: slot.title,
      picked: chosen.length + locked, count: slot.count + locked, complete: chosen.length >= slot.count,
      names: chosen.map(v => slot.options.find(o => o.value === v)?.label).filter(Boolean),
      swaps: slot.swaps ?? 0, removed: removedCount(slot, chosen),
      isCantrips: slot.spell?.role === "cantrips"
    };
  });
}
