import { tableFigure } from "./class-table.mjs";

/** Pages found for a class, by "package:name". Each is searched for once. */
const pageCache = new Map();

/** The compendium package a class item came from, or null. A world Item copy still remembers the compendium it was from. */
function packageOf(item) {
  for ( const source of [item.flags?.dnd5e?.sourceId, item._stats?.compendiumSource] ) {
    const name = source ? foundry.utils.parseUuid(source)?.collection?.metadata?.packageName : null;
    if ( name ) return name;
  }
  return null;
}

/** HTML of the journal pages named after a class: the world's own, then those of the package the class came from. */
async function classPages(name, packageName) {
  const key = `${packageName}:${name}`;
  if ( !pageCache.has(key) ) {
    const journals = [...game.journal];
    for ( const pack of game.packs.filter(p => (p.documentName === "JournalEntry") && (p.metadata.packageName === packageName)
      && p.visible) ) {
      try {
        journals.push(...await pack.getDocuments());
      } catch(err) {
        console.warn(`character-wizard | Could not read ${pack.collection}`, err);
      }
    }
    const wanted = name.toLowerCase();
    pageCache.set(key, journals.flatMap(j => Array.from(j.pages))
      // A page named after the class, or any page of a journal named after it (an imported "Artificer" journal).
      .filter(page => [page.name, page.parent?.name].some(n => n?.toLowerCase() === wanted)
        && page.testUserPermission(game.user, "OBSERVER"))
      .map(page => page.text?.content ?? ""));
  }
  return pageCache.get(key);
}

/**
 * A figure for a class at its level, read from its table: in the class item's own description, or on the class's journal
 * page in the content it came from.
 * @param {Item5e} cls
 * @param {RegExp} [heading]  The column wanted; cantrips by default.
 * @returns {Promise<number>}  0 when there is no such table.
 */
export async function tableColumn(cls, heading) {
  const level = cls.system.levels || 1;
  const own = tableFigure(cls.system.description?.value, level, heading);
  if ( own ) return own;
  const packageName = packageOf(cls);
  for ( const html of await classPages(cls.name, packageName) ) {
    const figure = tableFigure(html, level, heading);
    if ( figure ) return figure;
  }
  return 0;
}

/** Cantrips a class knows at its level, from its table. */
export const tableCantrips = cls => tableColumn(cls);
