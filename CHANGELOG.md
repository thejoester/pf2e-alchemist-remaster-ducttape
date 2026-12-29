# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [14.3.3] - 2026-12-29
### Fixed
- **Compatibility:** [Issue #104](https://github.com/thejoester/pf2e-alchemist-remaster-ducttape/issues/104) - Coagulant Immunity no longer triggers a libWrapper warning at world load when Kineticist's Companion is active. If libWrapper is installed, the module now uses it, and it is listed as a recommended module.

### Changed
- **Localization:** Updated Polish translations. Credit: [Lioheart](https://github.com/Lioheart)!

## [14.3.2] - 2026-12-16
### Added
- **Coagulant Immunity:** Healing from a coagulant item (such as a Chirurgeon's field vial) now gives the target the **Effect: Coagulant Immunity** effect (a custom effect made for this module, not part of the PF2e system), and a target that already has it regains no Hit Points from further coagulant healing. With the Chirurgeon's Advanced Vials (11th level), a field vial used on a creature at half Hit Points or lower ignores the immunity.

### Fixed
- **Level Up:** [Issue #101](https://github.com/thejoester/pf2e-alchemist-remaster-ducttape/issues/101) - The "Add lower level versions" option now works. When your alchemist levels up, any lower level versions of formulas they know and are missing get added along with the new ones.
- **Level Up:** [Issue #102](https://github.com/thejoester/pf2e-alchemist-remaster-ducttape/issues/102) - Changes to the level-up settings now take effect right away, without reloading the world.

## [14.3.1] - 2026-11-25
### Fixed
- **Localization:** fixed missing localization keys.

## [14.3.0] - 2026-11-20
### Added
- **Healthcheck button:** The module settings now have a "Run Healthcheck" button that opens a quick report: your game system, whether the required alchemical content is present (including PF2e Anachronism on Starfinder 2e), the state of the formula index, and a rundown of each Quick Alchemy character (class or archetype, class DC, versatile vials on hand, and feats like Improbable Elixirs), plus a few key setting values. Handy for spotting a missing module or an empty index before it causes trouble at the table. The report window also has **Copy Markdown to Clipboard** and **Copy Text to Clipboard** buttons so you can paste it into a GitHub issue or a Discord message when asking for help.
- **Improbable Elixirs:** An alchemist with the Improbable Elixirs feat can already see their known potions (level 9 or lower) in the Quick Alchemy list. Now when one is crafted it comes out as a proper infused alchemical elixir, so it gains the elixir and alchemical traits, loses the magical trait, and works with Powerful Alchemy and the rest of the alchemical-item features.
- **Search the Quick Alchemy list:** When the craft list has more than a handful of formulas, it becomes a searchable dropdown: start typing to filter your formulas by name or trait (for example "acid" or "mutagen"), then click or use the arrow keys and Enter to pick one. Can be turned off in the module settings.

### Changed
- **Starfinder 2e setup check:** The missing-PF2e-Anachronism warning now has a "Don't show this warning again" checkbox, so a GM who knows the setup can dismiss it for good in that world.

## [14.2.2] - 2026-11-15
### Fixed
- **Toxicologist Poison Quick Vial:** The vial's item bonus to attack rolls was applying from 1st level instead of starting at 4th. It now scales correctly (+1 at 4th, +2 at 12th, +3 at 18th), matching the standard Quick Vial.
- **Starfinder 2e formula index:** On Starfinder 2e games the alchemical formula index came up empty, which also left level-up formula learning with nothing to draw from. It now reads the alchemical items from the PF2e Anachronism module (where the Starfinder 2e Alchemist's gear lives), so the index and level-up formulas populate as they do on Pathfinder 2e.

### Added
- **Starfinder 2e setup check:** On a Starfinder 2e world, the GM is now warned at load if the PF2e Anachronism module (which supplies the Alchemist and its items) is missing or disabled, so it's clear why the formula list would otherwise be empty.

### Changed
- **Automatic index refresh after updates:** The alchemical formula index now rebuilds itself the first time a world loads after the module is updated, so fixes to what gets indexed apply without anyone clearing or rebuilding it by hand.

## [14.2.1] - 2026-11-07
### Fixed
- **SF2e Support:** The module's compendiums now work in Starfinder 2e games. The items compendium ships a Starfinder 2e copy so Quick Alchemy, Healing Bomb, and the other features can find their items, and the macros and journal compendiums are now available in both Pathfinder 2e and Starfinder 2e.

## [14.2.0] - 2026-11-05
### Added
- **SF2e Support:** Added system support so this module can be used in Starfinder 2e games on FoundryVTT.

### Fixed
- **[#95](https://github.com/thejoester/pf2e-alchemist-remaster-ducttape/pull/95) Foundry v14.370 compatibility:** Items in the module's compendiums would not open in Foundry v14.370 (they threw an error instead). They now open correctly. Thanks to [MartinChaves](https://github.com/martinchaves)!
- **Foundry v14 chat compatibility:** Updated chat message handling to Foundry's current API so Quick Alchemy roll/use buttons, Healing Bomb buttons, and collapsible chat cards keep working in current and future Foundry versions.

## [14.1.4] - 2026-10-02
### Changed
- **Localization:** Updated Chinese (cn) localization. Thanks [AlphaStarguide](https://github.com/AlphaStarguide)!

## [14.1.3] - 2026-10-01
### Fixed
- **[#90](https://github.com/thejoester/pf2e-alchemist-remaster-ducttape/issues/90) Toxicologist Advanced Vials:** The persistent poison damage from Advanced Vials was rolling the vial's full damage dice instead of a flat amount equal to the vial's splash damage. It now deals the correct flat persistent damage (1 / 2 / 3 / 4 by level), matching the splash value.

## [14.1.2] - 2026-09-11
### Fixed
- **Quick Alchemy (Munitions Machinist):** Fixed characters with the [Munitions Machinist](https://2e.aonprd.com/Feats.aspx?ID=3172) feat being rejected as "not an Alchemist" when running Quick Alchemy. 
- **Quick Alchemy (Firework Technician):** Fixed characters with the [Firework Technician](https://2e.aonprd.com/Archetypes.aspx?ID=119) dedication being rejected as "not an Alchemist". Their Quick Alchemy crafts fireworks consumables (fireworks, black powder, sparkler), so they get the Consumable option only, not the Weapon (bomb) or Quick Vial options.
  - Automatically converts their versatile vials to fire damage and changes acid trait to fire. 
- **Quick Alchemy:** End-of-turn cleanup no longer lists an item as "removed" in chat if its deletion actually failed.

## [14.1.1] - 2026-08-12
### Fixed
- **[#87](https://github.com/thejoester/pf2e-alchemist-remaster-ducttape/issues/87) Quick Alchemy (Wandering Chef):** Fixed the "Select a food to craft" dropdown showing empty. Alchemical foods are identified by the `alchemical-food` otherTag, which was not stored in the alchemical index, so the food lookup never matched. The index now stores `otherTags`, and the food check reads it from both index entries and full documents. The index schema was bumped so existing worlds rebuild automatically on next load. 
### Changed
- **Logging:** Standardized console log prefixes to `PF2e Alchemist Remaster Duct Tape`, fixing a typo (`P2Fe`) and inconsistent casing in the debug log output.

## [14.1.0] - 2026-07-20
### Added
- **Mutagenist Field Vials:** Added macro to support [Mutagenist Field Vials](https://2e.aonprd.com/ResearchFields.aspx) benefits, allowing alchemist to drink a versatile vial to suppress a mutagen's drawback for 1 minute (skill penalties, energy weaknesses, imposed conditions such as Hydra's Clumsy and Pallesthetic's Blinded, degree-of-success downgrades, and more) while leaving its benefits intact, then restores it automatically when the minute is up. 
  - A short-lived marker effect shows the suppression on the token; delete it to end the suppression early.
  - If multiple mutagens are active, it will prompt which to mutagen to suppress the effects of. 
  - Macro is named `Mutagenist Field Vial` and is in the compendium. 
### Changed
- **Localization (translators, please read):** Converted localization keys from `SCREAMING_CASE` to `camelCase`. All language files were renamed mechanically, so no translated text changed. Any in-progress translation work will need the same rename applied. 
- **Localization:** Dynamic localization implemented. 
### Fixed
- **Localization:** Chat text and buttons for the healing vial features were hardcoded in English and are now localized.

## [14.0.4] - 2026-07-03
### Fixed
- **Quick Alchemy:** Fixed error with mutagenist Advanced Vial feature when making quick vials.

## [14.0.3] - 2026-07-03
### Fixed
- **Quick Alchemy:** Fixed error with healing quick vial when choosing "Thrown" preventing chat message from being created with "Roll Healing" button.

## [14.0.2] - 2026-05-30
### Changed
- **Localization:** Updated Polish translations. Credit: [Lioheart](https://github.com/Lioheart)!

## [14.0.1] - 2026-05-30
### Changed
- **Localization:** Updated Chinese (cn) localization. Thanks [AlphaStarguide](https://github.com/AlphaStarguide)!
- **Localization:** Updated French localization. Credit [Rectulo](https://github.com/rectulo).

## [14.0.0] - 2026-05-25
### Changed
- **Versioning:** Correcting error of previously released 13.0.0 that should have been 3.0.0, which prevented users on that version from receiving updates. This release is equivalent to 3.1.0 with the versioning correction. Resetting version to 14.x going forward as this release is for the Foundry v14 release (still compatible with v13 for now).

## [3.1.0] - 2026-05-25
### Added
- **Healing Bomb:** Added setting "Healing Bomb: Use Player Core 2 Errata Rules" (enabled by default). Based on the [Player Core 2 errata (Spring 2026, 1st Printing)](https://paizo.com/pathfinder/faq), Healing Bomb is now an Interact action that automatically hits with no attack roll required. The target within 20 feet is healed as though they drank the elixir, and adjacent creatures receive splash healing equal to the elixir's number of dice. Disable this setting to use the original rules, which require a ranged Strike roll.
### Changed
- **Settings:** The module settings page now has labeled section headers (Quick Alchemy, Powerful Alchemy, Healing Bomb, Level Up, Vial Search, Display, Module) to make it easier to find what you're looking for.

## [3.0.1] - 2026-04-29
### Changed
- **Localization:** Updated French localization. Credit [Rectulo](https://github.com/rectulo).
- **Localization:** Updated Polish translations. Credit: [Lioheart](https://github.com/Lioheart)!
- **Localization:** Updated Chinese (cn) localization. Thanks [AlphaStarguide](https://github.com/AlphaStarguide)!
### Fixed
- Fixed version typo, 13.0.0 should have been 3.0.0!

## [3.0.0] - 2026-04-13
### Changed
- **V14:** PF2e Alchemist Remaster Duct Tape is officially released for FoundryVTT v14!
- **Localization:** Updated and cleaned up english localizations.
### Fixed
- **Powerful Alchemy:** Save DC in damage roll is now updated to Alchemist Class DC if alchemist has **Powerful Alchemy**.
  - Also added inline check to the **Powerful Alchemy** message when item is created with **Quick Alchemy** with Class DC.

## [2.15.4] - 2026-03-10
### Changed
- **Localization:** Updated French localization. Credit [Rectulo](https://github.com/rectulo).

## [2.15.3] - 2026-02-09
### Changed
- **Localization:** Updated Polish translations. Credit: [Lioheart](https://github.com/Lioheart)!

## [2.15.2] - 2026-02-04
### Changed
- **Localization:** Updated Chinese (cn) localization. Thanks [AlphaStarguide](https://github.com/AlphaStarguide)!

## [2.15.1] - 2026-02-04
### Fixed
- **Level Up:** Fixed issue preventing lower level versions of formulas from being removed when leveling up or running macro.

## [2.15.0] - 2025-11-16
### Added
- **Quick Alchemy:** Added support for [Improbable Elixirs](https://2e.aonprd.com/Feats.aspx?ID=5800) feat.
### Changed
- **Indexing:** Reworked the index of items used in the module
  - Now will include potions (for Improbable Elixirs).
  - Only re-index if index is 3 days old, speeding up loading as every player does not need to re-index every refresh.
- **Module:** Cleaned up older unused code, formatting of comments.

## [2.14.10] - 2025-11-12
### Fixed
- **Quick Alchemy:** fixed error in Poison Quick Vial that triggered it as needing reload.
- **Quick Alchemy:** fixed but preventing effect from limiting to 10 minutes from Quick Alchemy items being applied by player.
### Added
- **Macro:** Added Macro (Adjust Effect Duration) that GM or players can use to list any effect on selected token that has duration longer than 10 minutes, and reduce it to 10 minutes.

## [2.14.9] - 2025-10-27
### Fixed
- **Quick Alchemy:** Fixed issue when throwing Chirurgeon Field vial, apply healing button should now work for target player.

## [2.14.8] - 2025-10-24
### Fixed
- **Level Up:** Fixed issue not upgrading Cooperative Waffles due to no `lesser` tag in original item.
  - This may be an issue with other items that have a `greater` version but no `lesser` on the base item, if you come across one please let me know!

## [2.14.7] - 2025-10-05
### Fixed
- **Localization:** Updated module.json file to add French localization (fr.json)
- **Localization:** Fixed bug causing localization in toxicologist persistent poison tag for chat message and damage roll window.

## [2.14.6] - 2025-10-02
### Changed
- **Localization:** Updated French localization. Credit [Rectulo](https://github.com/rectulo).

## [2.14.5] - 2025-09-26
### Fixed
- **Vial Search:** fixed bug where alchemist dedication would be prompted to add vials after 10+ minutes.
- **Powerful Alchemy:** fixed bug where it would send item description to chat before modifying the DC.

## [2.14.4] - 2025-09-23
### Changed
- **Formula Search:** updated the search on the formula page to also seach traits, and description. Credit to [crash1115](https://github.com/crash1115) for the suggestion!

## [2.14.3] - 2025-09-20
### Added
- **Localization:** added French localization. Credit [Rectulo](https://github.com/rectulo).

## [2.14.2] - 2025-09-11
### Added
- **Quick Alchemy:** Added better support for Chirurgeon Field Vial. Will prompt to Throw or craft:
  - Throw: will throw at targeted creature, roll a heal and place chat message to apply healing.
  - Craft: Crafts item and creates chat message to use.

## [2.14.1] - 2025-09-11
### Changed
- Merged compendiums into folder "PF2e Alchemist Duct Tape".
- updated release process to elimiate file spam in packs/ directory

## [2.14.0] - 2025-09-01
### Changed
- **Quick Alchemy:** Sorting inventory and craft lists alphabetically
- **Quick Alchemy:** Excluding already unstable and versatile-vials
### Fixed
- **Quick Alchemy:** fixed bug in Unstable concoction that posted note in chat card about Flat check twice, and completed localization for additions.

## [2.13.8] - 2025-08-31
### Fixed
- **Quick Alchemy:** fixed bug in Unstable Concoction that only replaced first damage dice imbed in description.

## [2.13.7] - 2025-08-30
### Added
- **Quick Alchemy:** Added support for [Unstable Concoction](https://2e.aonprd.com/Feats.aspx?ID=5790).
### Fixed
- **Quick Alchemy:** Fixed support for [Toxicologist Field Benefit](https://2e.aonprd.com/ResearchFields.aspx?ID=8), instead of making duplicate of item now applies Rule Element to actor that applies Quick Vial poison damage for selected weapon.

## [2.13.6] - 2025-08-27
- **Localization:** Updated Chinese translations. Credit: [AlphaStarguide](https://github.com/AlphaStarguide).

## [2.13.5] - 2025-08-23
### Changed
- added some debugging code and updated Compendium Journal.

## [2.13.4] - 2025-08-23
### Fixed
- **Module:** accident caused bad versions of multiple files to be packaged. Rolled back to 2.13.0 and then updated to include all subsequent features.
### Changed
- **Journal:** Updated Journal in compendium with more information on the module and features.

## [2.13.3] - 2025-08-22
### Fixed
- **Quick Alchemy:** Fixed mistake on last update that reverted Quick Alchemy macro.

## [2.13.2] - 2025-08-22
### Fixed
- **Vial Search:** Fixed error that prevented Vial Search from working properly for Archetypes or dedication based alchemists.

## [2.13.1] - 2025-08-22
### Fixed
- **Quick Alchemy:** Fixed but preventing player from creating Healing Quick Vial.

## [2.13.0] - 2025-08-17
### Added
- **Quick Alchemy:** Added item description on Quick Alchemy macro when selecting item to craft vor v13.
  - Can disable in settings.
- **Module:** Module is no longer supporting Foundry v12.
### Changed
- **Module:** Made several changes to improve performance.
- **Level Up:** For performance, when leveling up it will only prompt for/add highter level formulas for Alchemical items. If you want to manually run a full check on all items the "Update Formulas" macro in the module compendium will do so, but is slower.
- **Module:** Updated module Journal to have more details on features, settings, etc.

## [2.12.3] - 2025-08-15
### Fixed
- Okay I was wrong, barring any major bugs from now on however, this should be the last v12 update
- **Quick Alchemy:** Fixed bug preventing Double Brew option from showing. ([Issue 56](https://github.com/thejoester/pf2e-alchemist-remaster-ducttape/issues/56))
### Changed
- **Localization:** Updated Polish translations. Credit: [Lioheart](https://github.com/Lioheart)
- **Localization:** Updated Chinese translations. Credit: [AlphaStarguide](https://github.com/AlphaStarguide)
- **Localization:** Updated British Portuguese translation with google translate, if changes needed please submit PR or issue. Original Credit: [Charlinho](https://github.com/Chrystian-Carvalho)

## [2.12.2] - 2025-08-14
### Added
- **Quick Alchemy:** Added item description on Quick Alchemy when selecting item to craft.
  - This is a v12 feature only for this release.
  - This release will be the final v12 release, and the next release will contain this feature for v13
### Fixed
- - **Quick Alchemy:** Fixed issue where non alchemical items could be selected and crafted with the Quick Alchemy macro. ([Issue 52](https://github.com/thejoester/pf2e-alchemist-remaster-ducttape/issues/52))

## [2.12.1] - 2025-08-11
### Fixed
- Fixing missing script inclusion in module.json

## [2.12.0] - 2025-08-11
### Added
- **Quick Alchemy:** When applying an effect from an item created with Quick Alchemy, will limit duration of effect to 10 minutes per raw (https://2e.aonprd.com/Actions.aspx?ID=2801)
  - Added note to description to apply before use.
  - Will only work if effect is applied before clicking on "Use".

## [2.11.1] - 2025-07-15
### Added
- **Localization:** Added Chinese (cn) localization. Thanks [AlphaStarguide](https://github.com/AlphaStarguide)!

## [2.11.0] - 2025-06-21
### Added
- **Quick Alchemy:** Added support for [Munition Machinist Feat](https://2e.aonprd.com/Feats.aspx?ID=3172).
- **Quick Alchemy:** Added support for [Firework Technician Dedication](https://2e.aonprd.com/Archetypes.aspx?ID=119).
  - Note: Currently no way to limit crafting to 'firework' items, so will show all formulas.

## [2.10.0] - 2025-06-19
### Added
- **Quick Alchemy:** Added support for [Wandering Chef Dedication](https://2e.aonprd.com/Feats.aspx?ID=7053).
  - When running Quick Alchemy macro will just open dialog to select food to create from formulas.

## [2.9.10] - 2025-06-12
### Fixed
- **Quick Alchemy:** Fixed bug when sending message to chat, it would link an existing item not the temporary item just created.

## [2.9.9] - 2025-06-10
### Fixed
- **Healing Bomb:** Fixed bug in code preventing healing bomb item to be created correctly.
- **Healing Bomb:** Fixed logic in Healing Bombs to match RAW (https://2e.aonprd.com/Feats.aspx?ID=5773):
  - Splash Healing applies on success or better (was only on Crit Success).
  - Spash Healing only applies to adjacent creatures, not also to target.
- **LevelUp:** Fixed bug when prompting to add/remove formulas upon leveling up where closing the prompt window not resolve the dialog causing that code to hang, and that character to possibly not be prompted in the future.
- **Quick Alchemy:** Updated Style to prevent wrapping of button text.

## [2.9.8] - 2025-06-09
### Changed
- **Quick Alchemy:** Improved Quick Alchemy macro to be more efficient when pulling list of formulas, now should load instantly!

## [2.9.7] - 2025-06-06
### Fixed
- **Settings:** Fixed jQuery check in settings that was causing error in console in v13, and not disabling "collapse item description in chat" if this was being done by [xdy-pf2e-workbench module](https://github.com/xdy/xdy-pf2e-workbench).
- **Powerful Alchemy:** Fixed DC replacement for items such as Glue Bomb using newer '/act escape dc=28' format.
