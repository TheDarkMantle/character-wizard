# Level-up plan (2024 rules)

Status: planned 2026-12-31, not built.

## Scope of the first version

- 2024 rules only. A 2014 class gets a "not supported yet" notice.
- One class only. A character with two classes gets a "multiclassing not supported yet" notice.
- One level per run. With XP for two levels, run it twice.
- Opens only from the hat button (and the sheet's header menu entry). No automatic pop-up.

## When the hat button shows

- Level 0, unlocked sheet: creation, as today.
- Level 1 to 19 with enough XP for the next level: level-up.
  "Enough" is the system's own test: XP is at or above the next level's threshold (the full, red bar).
- World leveling mode "no XP" (milestone): there is no XP to check, so the button shows on an unlocked sheet.

Open: show the level-up button on a locked sheet too? Recommended yes, so a player sees it when the bar fills.

## Steps

Only the steps that apply to this level are shown.

1. **Hit points:** average or roll. A roll goes to chat.
2. **New features:** what the class, subclass, species and feats grant at this level.
3. **Choices:** subclass (level 3), ability score increase or feat (level 4, 8, ...), and any skill, weapon
   mastery, feature or invocation picks.
4. **Spells:** new cantrips and prepared spells up to the new count; a Wizard adds 2 spells to the spellbook.
5. **Review**, then Level Up.

Nothing changes on the actor until Level Up is pressed.

## How it works

Same engine as creation: a copy of the actor, the system's own `advancement.apply`, one bulk update. The new part
is raising the level of a class the actor already has (creation only adds classes). The order copies dnd5e's
`createLevelChangeSteps`, so lowering the level on the sheet still undoes it.

It reads the items on the sheet, so a character built by hand or without the wizard should work if its class has
advancements. It does not go back and fill choices skipped at earlier levels.

## Build order (each one testable on its own)

1. Button and XP check, hit points, automatic features, review. Test: "Dwarf Barb" to 2.
2. Choices, subclass, ability score increase or feat. Test: Barbarian to 3 and 4, Fighter to 2.
3. Spells. Test: Cleric, Wizard, Bard, Warlock.
4. A test matrix for all 12 classes, levels 2 to 5.

## Later

- Replacing an old spell, cantrip, invocation or Fighting Style on level-up.
- Multiclassing.
- Offering level-up automatically (setting).
- 2014 rules.
