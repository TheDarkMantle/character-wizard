/**
 * Pure: read a figure from a class's level table, for a class whose data has no scale value for it. The table is read from
 * the journals of the content the user has installed; nothing from a book is kept here.
 */

const text = html => String(html ?? "").replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").replace(/\s+/g, " ").trim();

/**
 * @param {string} html     A page that may hold the class's table.
 * @param {number} level    Class level.
 * @param {RegExp} heading  The column wanted.
 * @returns {number}  The figure for that level, or 0 when no table has both the column and the level.
 */
export function tableFigure(html, level, heading = /^cantrips( known)?$/i) {
  for ( const table of String(html ?? "").match(/<table[\s\S]*?<\/table>/gi) ?? [] ) {
    const rows = (table.match(/<tr[\s\S]*?<\/tr>/gi) ?? [])
      .map(row => (row.match(/<t[dh][\s>][\s\S]*?<\/t[dh]>/gi) ?? []).map(text));
    const header = rows.findIndex(cells => cells.some(c => heading.test(c)));
    if ( header < 0 ) continue;
    const column = rows[header].findIndex(c => heading.test(c));
    const levels = rows[header].findIndex(c => /^level$/i.test(c));
    if ( levels < 0 ) continue;
    const row = rows.slice(header + 1).find(cells => parseInt(cells[levels], 10) === level);
    const value = parseInt(row?.[column], 10);
    if ( value > 0 ) return value;
  }
  return 0;
}
