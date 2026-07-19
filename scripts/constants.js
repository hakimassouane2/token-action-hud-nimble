/**
 * Module-based constants
 */
export const MODULE = {
  ID: "token-action-hud-nimble",
};

/**
 * Core module version required by the system module.
 * NB: Token Action HUD Core compares version parts as strings, so specifying a
 * minor/patch here forces an exact match. We lock only the major version ("2")
 * to stay compatible with any 2.x release (e.g. 2.1.1).
 */
export const REQUIRED_CORE_MODULE_VERSION = "2";

/**
 * Action type identifiers (used in encodedValue)
 */
export const ACTION_TYPE = {
  abilityCheck: "abilityCheck",
  savingThrow: "savingThrow",
  skill: "skill",
  item: "item",
  spell: "spell",
  feature: "feature",
  monsterFeature: "monsterFeature",
  utility: "utility",
  condition: "condition",
};

/**
 * Groups displayed in the HUD. Names are localization keys resolved in defaults.js.
 */
export const GROUP = {
  // Attributes / checks
  abilities: {
    id: "abilities",
    name: "tokenActionHud.nimble.abilities",
    type: "system",
  },
  savingThrows: {
    id: "savingThrows",
    name: "tokenActionHud.nimble.savingThrows",
    type: "system",
  },
  skills: { id: "skills", name: "tokenActionHud.nimble.skills", type: "system" },

  // Combat
  weapons: {
    id: "weapons",
    name: "tokenActionHud.nimble.weapons",
    type: "system",
  },
  features: {
    id: "features",
    name: "tokenActionHud.nimble.features",
    type: "system",
  },
  monsterFeatures: {
    id: "monsterFeatures",
    name: "tokenActionHud.nimble.monsterActions",
    type: "system",
  },
  monsterPassive: {
    id: "monsterPassive",
    name: "tokenActionHud.nimble.monsterPassive",
    type: "system",
  },
  monsterLegendary: {
    id: "monsterLegendary",
    name: "tokenActionHud.nimble.monsterLegendary",
    type: "system",
  },

  // Magic: the spell groups are derived at runtime (cantrips / utility /
  // tier 1..9), so no static group is declared here.

  // Inventory
  inventory: {
    id: "inventory",
    name: "tokenActionHud.nimble.inventory",
    type: "system",
  },
  consumables: {
    id: "consumables",
    name: "tokenActionHud.nimble.consumables",
    type: "system",
  },

  // Effects
  conditions: {
    id: "conditions",
    name: "tokenActionHud.nimble.conditions",
    type: "system",
  },

  // Utility
  combat: { id: "combat", name: "tokenActionHud.nimble.combat", type: "system" },
  token: { id: "token", name: "tokenActionHud.token", type: "system" },
  utility: { id: "utility", name: "tokenActionHud.utility", type: "system" },
};

/**
 * Nimble ability scores (system.abilities.*) — only 4 abilities, no constitution
 */
export const ABILITIES = {
  strength: { id: "strength", name: "NIMBLE.abilityScores.strength" },
  dexterity: { id: "dexterity", name: "NIMBLE.abilityScores.dexterity" },
  intelligence: { id: "intelligence", name: "NIMBLE.abilityScores.intelligence" },
  will: { id: "will", name: "NIMBLE.abilityScores.will" },
};

/**
 * Nimble saving throws (no constitution save)
 */
export const SAVING_THROWS = {
  strength: { id: "strength", name: "NIMBLE.savingThrows.strength" },
  dexterity: { id: "dexterity", name: "NIMBLE.savingThrows.dexterity" },
  intelligence: { id: "intelligence", name: "NIMBLE.savingThrows.intelligence" },
  will: { id: "will", name: "NIMBLE.savingThrows.will" },
};

/**
 * Nimble skills (system.skills.*)
 */
export const SKILLS = {
  arcana: { id: "arcana", name: "NIMBLE.skills.arcana" },
  examination: { id: "examination", name: "NIMBLE.skills.examination" },
  finesse: { id: "finesse", name: "NIMBLE.skills.finesse" },
  influence: { id: "influence", name: "NIMBLE.skills.influence" },
  insight: { id: "insight", name: "NIMBLE.skills.insight" },
  lore: { id: "lore", name: "NIMBLE.skills.lore" },
  might: { id: "might", name: "NIMBLE.skills.might" },
  naturecraft: { id: "naturecraft", name: "NIMBLE.skills.naturecraft" },
  perception: { id: "perception", name: "NIMBLE.skills.perception" },
  stealth: { id: "stealth", name: "NIMBLE.skills.stealth" },
};
