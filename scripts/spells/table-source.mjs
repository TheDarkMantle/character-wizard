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
      .filter(page => page.name.toLowerCase() === wanted && page.testUserPermission(game.user, "OBSERVER"))
      .map(page => page.text?.content ?? ""));
  }
  return pageCache.get(key);
}

/**
 * Cantrips a class knows at its level, read from its table: in the class item's own description, or on the class's journal
 * page in the content it came from.
 * @param {Item5e} cls
 * @returns {Promise<number>}  0 when there is no such table.
 */
export async function tableCantrips(cls) {
  const level = cls.system.levels || 1;
  const own = tableFigure(cls.system.description?.value, level);
  if ( own ) return own;
  const packageName = packageOf(cls);
  for ( const html of await classPages(cls.name, packageName) ) {
    const figure = tableFigure(html, level);
    if ( figure ) return figure;
  }
  return 0;
}
