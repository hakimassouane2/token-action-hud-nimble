import { GROUP } from "./constants.js";

/**
 * Default layout and groups
 */
export let DEFAULTS = null;

Hooks.once("tokenActionHudCoreApiReady", async (coreModule) => {
  const groups = GROUP;
  Object.values(groups).forEach((group) => {
    group.name = coreModule.api.Utils.i18n(group.name);
    group.listName = `Group: ${coreModule.api.Utils.i18n(
      group.listName ?? group.name
    )}`;
  });
  const groupsArray = Object.values(groups);

  DEFAULTS = {
    layout: [
      {
        nestId: "checks",
        id: "checks",
        name: coreModule.api.Utils.i18n("tokenActionHud.nimble.checks"),
        groups: [
          { ...groups.abilities, nestId: "checks_abilities" },
          { ...groups.savingThrows, nestId: "checks_savingThrows" },
          { ...groups.skills, nestId: "checks_skills" },
        ],
      },
      {
        nestId: "combat",
        id: "combat",
        name: coreModule.api.Utils.i18n("tokenActionHud.nimble.combat"),
        groups: [
          { ...groups.weapons, nestId: "combat_weapons" },
          { ...groups.features, nestId: "combat_features" },
          { ...groups.monsterFeatures, nestId: "combat_monsterFeatures" },
          { ...groups.monsterPassive, nestId: "combat_monsterPassive" },
          { ...groups.monsterLegendary, nestId: "combat_monsterLegendary" },
          { ...groups.combat, nestId: "combat_combat" },
        ],
      },
      {
        nestId: "spells",
        id: "spells",
        name: coreModule.api.Utils.i18n("tokenActionHud.nimble.spells"),
        // Subgroups (cantrips / utility / tiers) are added at runtime by the
        // action handler, so only the spells actually owned show up.
        groups: [],
      },
      {
        nestId: "inventory",
        id: "inventory",
        name: coreModule.api.Utils.i18n("tokenActionHud.nimble.inventory"),
        groups: [
          { ...groups.inventory, nestId: "inventory_inventory" },
          { ...groups.consumables, nestId: "inventory_consumables" },
        ],
      },
      {
        nestId: "conditions",
        id: "conditions",
        name: coreModule.api.Utils.i18n("tokenActionHud.nimble.conditions"),
        groups: [{ ...groups.conditions, nestId: "conditions_conditions" }],
      },
      {
        nestId: "utility",
        id: "utility",
        name: coreModule.api.Utils.i18n("tokenActionHud.utility"),
        // Subgroups (Combat / Jeton / Inventaire / Autre) are added at runtime
        // by the action handler, so they appear regardless of a user's saved
        // layout and only when they actually contain something.
        groups: [],
      },
    ],
    groups: groupsArray,
  };
});
