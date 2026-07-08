import { MODULE } from "./constants.js";

/**
 * Register module settings
 * Called by Token Action HUD Core to register Token Action HUD system module settings
 * @param {function} coreUpdate Token Action HUD Core update function
 */
export function register(coreUpdate) {
  game.settings.register(MODULE.ID, "showUnequippedItems", {
    name: game.i18n.localize(
      "tokenActionHud.nimble.settings.showUnequippedItems.name"
    ),
    hint: game.i18n.localize(
      "tokenActionHud.nimble.settings.showUnequippedItems.hint"
    ),
    scope: "client",
    config: true,
    type: Boolean,
    default: true,
    onChange: (value) => {
      coreUpdate(value);
    },
  });

  game.settings.register(MODULE.ID, "showSavingThrows", {
    name: game.i18n.localize(
      "tokenActionHud.nimble.settings.showSavingThrows.name"
    ),
    hint: game.i18n.localize(
      "tokenActionHud.nimble.settings.showSavingThrows.hint"
    ),
    scope: "client",
    config: true,
    type: Boolean,
    default: true,
    onChange: (value) => {
      coreUpdate(value);
    },
  });
}
