# Level-up plan (2024 rules)

Status: planned 2026-12-31. Step 1 confirmed in Foundry. Step 2 (choices) built, not yet tried. Feat choice excludes Fighting Style feats. Step 3 (spells) built, not yet tried; swaps are not covered. Eldritch Knight and Arcane Trickster casting added (Wizard list), not yet tried.

## Scope of the first version

- 2024 rules only. A 2014 class gets a "not supported yet" notice.
- One class only. A character with two classes gets a "multiclassing not supported yet" notice.
- One level per run. With XP for two levels, run it twice.
- Opens only from the hat button (and the sheet's header menu entry). No automatic pop-up.

## When the hat button shows

- Level 0, unlocked sheet: creation.
- Level 1 to 19 with XP at or above the next level's threshold: level-up, **locked or unlocked**.
- **Milestone leveling** (module setting, or a world that tracks no XP): XP is ignored and the button shows only on an
  unlocked sheet, so nobody clicks it by accident.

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

## Manage Spells and swapping

1. Manage Spells window for class spells (creation and level-up): built.
2. Swapping at level-up, not built. Decided: spells that can be changed on a long rest are not swapped in the wizard
   (a Wizard, Cleric or Druid only picks what the new level adds; change the rest on the sheet). Still to do: the
   level-up swaps of Bard, Sorcerer, Warlock, Eldritch Knight and Arcane Trickster (one spell and one cantrip).

## Later

- Replacing an old spell, cantrip, invocation or Fighting Style on level-up.
- Multiclassing.
- Offering level-up automatically (setting).
- 2014 rules.
