import { MODULE_ID } from "../constants.mjs";
import { getSetting } from "../settings.mjs";
import { worldRules } from "../content/catalog.mjs";
import { hatAction, levelUpBlocker } from "../levelup/eligibility.mjs";
import LevelUp from "../apps/level-up.mjs";

/** Can the current user use the wizard at all? */
function canUseWizard() {
  return game.user.isGM || getSetting("allowPlayers");
}

/** Can the current user create actors? The sidebar button starts a new character, so it needs this. */
function canCreateActors() {
  return CONFIG.Actor.documentClass.canUserCreate(game.user);
}

/** Character level of an actor (0 for a fresh, class-less character). */
export function characterLevel(actor) {
  return Number(actor?.system?.details?.level ?? 0) || 0;
}

/** No XP to check: the module's milestone setting, or a world that doesn't track XP at all. */
function milestoneLeveling() {
  return getSetting("milestoneLeveling") || (game.settings.get("dnd5e", "levelingMode") === "noxp");
}

/** What the wizard would do for this actor now: "create", "levelup" or null. */
function actionFor(actor, unlocked) {
  const xp = actor?.system?.details?.xp;
  return hatAction({
    level: characterLevel(actor), xp: Number(xp?.value ?? 0), nextXp: xp?.max ?? Infinity,
    milestone: milestoneLeveling(), unlocked
  });
}

/**
 * Open the right flow for an actor: creation when it's level 0, level-up when one is due.
 * @param {Actor} actor
 * @param {object} [options]
 * @param {boolean} [options.unlocked]  The sheet is in edit mode.
 */
export function openForActor(actor, { unlocked = false } = {}) {
  if ( characterLevel(actor) === 0 ) return game.modules.get(MODULE_ID).api.open({ actor });
  if ( actionFor(actor, unlocked) !== "levelup" ) {
    const key = milestoneLeveling() ? "UnlockFirst" : "NotEnoughXP";
    return ui.notifications.info(`CHARWIZ.Notify.${key}`, { localize: true });
  }
  const classes = actor.itemTypes.class.map(c => ({ rules: c.system.source?.rules }));
  const blocker = levelUpBlocker(classes, worldRules());
  if ( blocker ) return ui.notifications.info(`CHARWIZ.Notify.LevelUpBlocked.${blocker}`, { localize: true });
  return new LevelUp({ actor }).render({ force: true });
}

/**
 * Add the wizard button to the Actors sidebar header, for users who can create actors.
 * Matches core's own header buttons (icon + <span> label inside .header-actions) so it picks up their styling.
 */
function onRenderActorDirectory(app, html) {
  if ( !canUseWizard() || !canCreateActors() ) return;
  const header = html.querySelector(".directory-header");
  if ( !header || header.querySelector(".charwiz-launch") ) return;
  const label = game.i18n.localize("CHARWIZ.Launch");
  const button = document.createElement("button");
  button.type = "button";
  button.className = "charwiz-launch";
  button.dataset.tooltip = label;
  button.setAttribute("aria-label", label);
  const icon = document.createElement("i");
  icon.className = "fa-solid fa-hat-wizard";
  icon.setAttribute("inert", "");
  const span = document.createElement("span");
  span.textContent = label;
  button.append(icon, span);
  button.addEventListener("click", () => game.modules.get(MODULE_ID).api.open());
  const actions = header.querySelector(".header-actions");
  if ( actions ) actions.append(button);
  else header.prepend(button);
}

/** Add a "Character Wizard" entry to the character sheet's header controls menu. */
function onGetHeaderControls(sheet, controls) {
  const actor = sheet.document;
  if ( !canUseWizard() || !actor?.isOwner ) return;
  controls.push({
    icon: "fa-solid fa-hat-wizard",
    label: "CHARWIZ.Launch",
    action: "charwizOpen",
    onClick: () => openForActor(actor, { unlocked: sheet.isEditable && sheet.isEditMode })
  });
}

/**
 * Add a small wizard hat button beside the lock toggle in the window header: on an unlocked level 0 sheet to create
 * the character, and when a level is due to level up. It lives in the header, outside the sheet content, because
 * dnd5e disables clicks on anything in the content that it didn't add itself.
 */
function onRenderCharacterSheet(sheet) {
  const actor = sheet.document;
  const header = sheet.element?.querySelector(".window-header");
  header?.querySelector(".charwiz-header-button")?.remove();
  if ( !header || !canUseWizard() || !actor?.isOwner || !sheet.isEditable ) return;
  const unlocked = sheet.isEditMode;
  const action = actionFor(actor, unlocked);
  if ( !action ) return;
  const label = game.i18n.localize((action === "levelup") ? "CHARWIZ.LevelUp.Title" : "CHARWIZ.Launch");
  const button = document.createElement("button");
  button.type = "button";
  button.classList.add("header-control", "charwiz-header-button", "icon", "fa-solid", "fa-hat-wizard");
  button.dataset.tooltip = label;
  button.dataset.tooltipDirection = "DOWN";
  button.setAttribute("aria-label", label);
  // Like the lock toggle, keep the header from treating the press as the start of a window drag.
  button.addEventListener("pointerdown", event => event.stopPropagation());
  button.addEventListener("click", event => {
    event.preventDefault();
    openForActor(actor, { unlocked });
  });
  const toggle = header.querySelector(".mode-slider");
  if ( toggle ) toggle.after(button);
  else header.prepend(button);
}

/** Wire up all hooks. Called during "init". */
export function registerEntryPoints() {
  Hooks.on("renderActorDirectory", onRenderActorDirectory);
  Hooks.on("getHeaderControlsCharacterActorSheet", onGetHeaderControls);
  Hooks.on("renderCharacterActorSheet", onRenderCharacterSheet);
}
