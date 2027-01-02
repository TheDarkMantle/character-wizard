import { MODULE_ID } from "../constants.mjs";
import { tally } from "../advancement/slots.mjs";

/**
 * How a choice slot and its options are shown, shared by the creation wizard and level-up
 * (with `templates/shared/choices.hbs`).
 */

/** Slot data for the template: selection state and a progress label. */
export function prepareSlot(slot, selections, inspected) {
  const selected = selections[slot.key] ?? [];
  if ( slot.kind === "asi" ) {
    const counts = tally(selected);
    const full = selected.length >= slot.count;
    return {
      ...slot,
      asi: true,
      hint: slot.defaultSelection ? game.i18n.format("CHARWIZ.Choices.Standard", {
        default: Object.entries(tally(slot.defaultSelection))
          .map(([a, n]) => `${slot.options.find(o => o.value === a)?.label ?? a} +${n}`).join(", ")
      }) : "",
      canReset: !!slot.defaultSelection,
      progress: game.i18n.format("CHARWIZ.Choices.Points", { spent: selected.length, count: slot.count, cap: slot.cap }),
      complete: full,
      options: slot.options.map(o => ({
        ...o,
        points: counts[o.value] ?? 0,
        canRemove: !!counts[o.value],
        canAdd: !full && ((counts[o.value] ?? 0) < slot.cap),
        inspected: o.value === inspected?.value
      }))
    };
  }
  const optional = slot.count === 0;
  return {
    ...slot,
    progress: optional
      ? game.i18n.format("CHARWIZ.Choices.Optional", { selected: selected.length, max: slot.max })
      : game.i18n.format("CHARWIZ.Choices.Progress", { selected: selected.length, count: slot.count }),
    complete: selected.length >= slot.count,
    options: slot.options.map(o => ({
      ...o,
      selected: selected.includes(o.value),
      inspected: o.value === inspected?.value
    }))
  };
}

/**
 * Name, image and description for a choice option (cached): an item's own description, or for a
 * proficiency, the skill's ability or the weapon, armor or tool it names.
 * @param {{kind: string, value: string}} option
 */
export async function describeOption({ kind, value }, cache) {
  const cacheKey = `${kind}:${value}`;
  if ( cache.has(cacheKey) ) return cache.get(cacheKey);
  const info = (kind === "improvement") ? {
    name: game.i18n.localize(`CHARWIZ.LevelUp.Improve.${value}`),
    description: `<p>${game.i18n.localize(`CHARWIZ.LevelUp.ImproveHint.${value}`)}</p>`
  }
    : (kind === "trait") ? await describeTrait(value)
    : (kind === "size") ? { name: CONFIG.DND5E.actorSizes[value]?.label ?? value, description: "" }
      : (kind === "list") ? { name: dnd5e.registry.spellLists.forType(value)?.name ?? value, description: "" }
      : ["asi", "ability"].includes(kind) ? {
        name: CONFIG.DND5E.abilities[value]?.label ?? value, kind: game.i18n.localize("CHARWIZ.Choices.AbilityScore"),
        description: ""
      }
      : await describeItem(value);
  cache.set(cacheKey, info);
  return info;
}

async function describeItem(uuid) {
  const item = await fromUuid(uuid);
  if ( !item ) return null;
  const text = item.system.description?.value;
  if ( item.type !== "spell" ) return { name: item.name, img: item.img, description: await enrich(text, item) };
  return {
    name: item.name, img: item.img,
    kind: [item.labels?.level, item.labels?.school].filter(Boolean).join(" · "),
    description: await enrich(spellDetails(item) + (text ?? ""), item)
  };
}

/**
 * The facts a player weighs when picking a spell: casting time, range, components, duration, whether it is a ritual
 * or needs concentration, which classes have it, and a link to the spell itself.
 * @param {Item5e} spell
 * @returns {string}  HTML.
 */
function spellDetails(spell) {
  const labels = spell.labels ?? {};
  const yes = key => game.i18n.localize(spell.system.properties?.has(key) ? "CHARWIZ.Spells.Info.Yes" : "CHARWIZ.Spells.Info.No");
  const classes = Array.from(labels.classes ?? []);
  const rows = [
    ["CastingTime", labels.ritualActivation || labels.activation],
    ["Range", labels.range],
    ["Components", labels.components?.full],
    ["Duration", labels.concentrationDuration || labels.duration],
    ["Ritual", yes("ritual")],
    ["Concentration", yes("concentration")],
    ["Classes", classes.length ? game.i18n.getListFormatter({ type: "unit" }).format(classes) : ""]
  ].filter(([, value]) => value);
  const list = rows.map(([key, value]) => `<div><dt>${game.i18n.localize(`CHARWIZ.Spells.Info.${key}`)}</dt>`
    + `<dd>${Handlebars.escapeExpression(value)}</dd></div>`).join("");
  const link = `<p class="charwiz-spell-link">@UUID[${spell.uuid}]{${game.i18n.localize("CHARWIZ.Spells.Info.Open")}}</p>`;
  const source = spell.system.source?.label;
  const from = source ? `<p class="charwiz-spell-source">${Handlebars.escapeExpression(source)}</p>` : "";
  return `${from}<dl class="charwiz-spell-info">${list}</dl>${link}`;
}

/** Describe a trait key such as "skills:ath", "weapon:mar:longsword" or "tool:art:smith". */
async function describeTrait(key) {
  const Trait = dnd5e.documents.Trait;
  const [category, ...rest] = key.split(":");
  const id = rest.at(-1);
  const name = Trait.keyLabel(key) || key;
  const kind = CONFIG.DND5E.traits[category]?.labels?.title ?? "";
  const info = { name, kind, description: "" };

  if ( category === "skills" ) {
    const ability = CONFIG.DND5E.abilities[CONFIG.DND5E.skills[id]?.ability]?.label;
    if ( ability ) info.description = `<p>${game.i18n.format("CHARWIZ.Choices.SkillAbility", { ability })}</p>`;
    return info;
  }
  // Weapons, armor and tools have a base item in the system compendium with the rules text.
  const ids = { weapon: CONFIG.DND5E.weaponIds, armor: CONFIG.DND5E.armorIds, tool: CONFIG.DND5E.toolIds }[category];
  let itemId = ids?.[id];
  if ( itemId && (foundry.utils.getType(itemId) === "Object") ) itemId = itemId.id;
  const item = itemId ? await Trait.getBaseItem(itemId, { fullItem: true }) : null;
  if ( item ) {
    info.img = item.img;
    info.description = await enrich(item.system.description?.value, item);
    if ( category === "weapon" ) info.description += await masteryText(item.system.mastery);
  }
  return info;
}

/**
 * What a weapon's mastery property does ("Nick"), from the system's rules page for it. If the page can't be read or
 * has nothing to show, the mastery's name is a link to it.
 * @param {string} [mastery]  The weapon's mastery key.
 * @returns {Promise<string>}
 */
async function masteryText(mastery) {
  const rule = mastery && CONFIG.DND5E.weaponMasteries?.[mastery];
  if ( !rule ) return "";
  const name = game.i18n.localize(rule.label);
  let body = "";
  try {
    const page = rule.reference ? await fromUuid(rule.reference) : null;
    if ( page?.text?.content ) body = (await enrich(page.text.content, page)).trim();
  } catch(err) {
    console.warn(`character-wizard | Could not read the rules page for ${mastery}`, err);
  }
  if ( !body ) body = rule.reference ? await enrich(`<p>@UUID[${rule.reference}]{${name}}</p>`) : "";
  return `<h4>${game.i18n.format("CHARWIZ.Choices.Mastery", { name })}</h4>${body}`;
}

export async function enrich(html, relativeTo) {
  const TextEditor = foundry.applications.ux.TextEditor.implementation;
  const enriched = await TextEditor.enrichHTML(await withoutHiddenEmbeds(html ?? ""), { relativeTo });
  return withoutLicenseLocks(enriched);
}

/**
 * Remove the placeholder the system draws for rules text it may not show: a large lock and "This is free rules
 * content that isn't covered under the Creative Commons license...". It sits where the SRD 5.2 backgrounds and
 * classes embed their full text, and tells a player nothing.
 * @param {string} html  Enriched HTML.
 * @returns {string}
 */
function withoutLicenseLocks(html) {
  if ( !/creative commons|free-rules-embed|fa-lock/i.test(html) ) return html;
  const template = document.createElement("template");
  template.innerHTML = html;
  const locked = el => /creative commons/i.test(el.textContent) || !!el.querySelector(".fa-lock, [class*='lock']");
  for ( const embed of template.content.querySelectorAll(".free-rules-embed") ) if ( locked(embed) ) embed.remove();
  // Anything of the same kind that isn't marked: the smallest block that holds the license sentence.
  const walker = document.createTreeWalker(template.content, NodeFilter.SHOW_TEXT);
  const hits = [];
  for ( let node = walker.nextNode(); node; node = walker.nextNode() ) {
    if ( /isn.t covered under the Creative Commons/i.test(node.textContent) ) hits.push(node);
  }
  for ( const node of hits ) {
    const block = node.parentElement?.closest("figure, section, aside, div, p");
    if ( block && (block.textContent.length < 500) ) block.remove();
  }
  return template.innerHTML;
}

/**
 * Take out `@Embed[...]` references to journal pages this user can't open. The system's SRD 5.2 backgrounds and
 * classes embed their rules text from a journal in a rules compendium; for a player who can't see that compendium
 * Foundry draws a large lock in its place.
 */
async function withoutHiddenEmbeds(html) {
  let result = html;
  for ( const match of html.matchAll(/@Embed\[([^\]\s]+)[^\]]*\]/g) ) {
    let visible = false;
    try {
      const document = await fromUuid(match[1]);
      visible = !!document && (document.testUserPermission?.(game.user, "OBSERVER") ?? true);
    } catch(err) {
      console.warn(`${MODULE_ID} | Could not check an embedded page`, err);
    }
    if ( !visible ) result = result.replace(match[0], "");
  }
  return result;
}

/**
 * Open an item's own sheet, from a "You get" name.
 * @param {string} uuid      The item's compendium or world UUID.
 * @param {Item} [fallback]  Shown when there is no UUID: the character's working copy.
 */
export async function openItemSheet(uuid, fallback) {
  const item = (uuid ? await fromUuid(uuid) : null) ?? fallback;
  item?.sheet.render({ force: true });
}
