/** Pure helpers for the Manage Spells window: one list of spells by level, built from the class's spell slots. */

/**
 * The spells on offer, merged across the slots and grouped by spell level. A spell can carry more than one mark: a Wizard
 * writes it into the spellbook and prepares it separately.
 * @param {object[]} slots  The spell slots: `{ key, spell: { role }, options, current? }`.
 * @param {Record<string, string[]>} selections
 * @returns {{ level: number, rows: object[] }[]}  Each row: `{ value, name, img, known, marks }`; each mark
 *   `{ role, slotKey, checked, locked, disabled }`. A locked mark is a spell the character already has.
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
    for ( const entry of slot.current ?? [] ) {
      rowFor(entry).marks.push({ role: slot.spell.role, slotKey: slot.key, checked: true, locked: true, disabled: true });
    }
  }
  const owned = new Set([...rows.values()].map(r => lower(r.name)));

  for ( const slot of slots ) {
    const chosen = new Set(selections[slot.key] ?? []);
    const full = chosen.size >= slot.count;
    for ( const option of slot.options ) {
      // A copy of a spell already listed as the character's own isn't listed again.
      if ( !rows.has(option.value) && owned.has(lower(option.label)) ) continue;
      const row = rowFor(option);
      const checked = chosen.has(option.value);
      if ( option.disabled ) row.known = true;
      // With one pick, choosing another moves the tick; with several, the rest wait until one is unticked.
      row.marks.push({ role: slot.spell.role, slotKey: slot.key, checked, locked: false,
        disabled: !!option.disabled || (!checked && full && (slot.count > 1)) });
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
 * How far each pick has got.
 * @returns {{ key: string, title: string, picked: number, count: number, names: string[], complete: boolean }[]}
 */
export function spellProgress(slots, selections = {}) {
  return slots.map(slot => {
    const chosen = selections[slot.key] ?? [];
    return {
      key: slot.key, title: slot.title, picked: chosen.length, count: slot.count, complete: chosen.length >= slot.count,
      names: chosen.map(v => slot.options.find(o => o.value === v)?.label).filter(Boolean)
    };
  });
}
