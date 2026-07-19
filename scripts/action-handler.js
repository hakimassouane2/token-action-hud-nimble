import { ABILITIES, SAVING_THROWS, SKILLS } from "./constants.js";

/**
 * Nimble heroic actions & reactions (characters only).
 * `id`/`kind` map to game.nimble.macros.activateHeroicActionMacro(id, kind).
 * "move" and "assess" open the sheet to pick a skill / confirm movement;
 * the reactions resolve through chat as on the character sheet.
 */
const HEROIC_ACTIONS = [
  {
    id: "move",
    kind: "action",
    name: "tokenActionHud.nimble.heroic.move",
    desc: "tokenActionHud.nimble.heroic.desc.move",
    img: "icons/skills/movement/figure-running-gray.webp",
  },
  {
    id: "assess",
    kind: "action",
    name: "tokenActionHud.nimble.heroic.assess",
    desc: "tokenActionHud.nimble.heroic.desc.assess",
    img: "icons/creatures/eyes/human-single-blue.webp",
  },
];
const HEROIC_REACTIONS = [
  {
    id: "defend",
    kind: "reaction",
    name: "tokenActionHud.nimble.heroic.defend",
    desc: "tokenActionHud.nimble.heroic.desc.defend",
    img: "icons/magic/defensive/shield-barrier-deflect-teal.webp",
  },
  {
    id: "interpose",
    kind: "reaction",
    name: "tokenActionHud.nimble.heroic.interpose",
    desc: "tokenActionHud.nimble.heroic.desc.interpose",
    img: "icons/skills/movement/arrow-upward-yellow.webp",
  },
  {
    id: "opportunity",
    kind: "reaction",
    name: "tokenActionHud.nimble.heroic.opportunity",
    desc: "tokenActionHud.nimble.heroic.desc.opportunity",
    img: "icons/skills/melee/unarmed-punch-fist.webp",
  },
  {
    id: "help",
    kind: "reaction",
    name: "tokenActionHud.nimble.heroic.help",
    desc: "tokenActionHud.nimble.heroic.desc.help",
    img: "icons/skills/social/diplomacy-handshake.webp",
  },
];

export let ActionHandler = null;

Hooks.once("tokenActionHudCoreApiReady", async (coreModule) => {
  /**
   * Extends Token Action HUD Core's ActionHandler class and builds
   * system-specific actions for the HUD.
   */
  ActionHandler = class ActionHandler extends coreModule.api.ActionHandler {
    /**
     * Build system actions
     * Called by Token Action HUD Core
     * @override
     * @param {array} groupIds
     */
    async buildSystemActions(groupIds) {
      if (!this.actor) return;

      this.actorType = this.actor.type;
      this.system = this.actor.system ?? {};

      // Sorted item collection (sortItemsByName returns a Map; we want item objects)
      this.items = [
        ...coreModule.api.Utils.sortItemsByName(this.actor.items).values(),
      ];

      // Settings (read from this module's namespace)
      this.showUnequippedItems = this.#getSetting("showUnequippedItems", true);
      this.showSavingThrows = this.#getSetting("showSavingThrows", true);

      this.#buildAbilities();
      this.#buildSavingThrows();
      this.#buildSkills();
      this.#buildWeapons();
      this.#buildFeatures();
      this.#buildMonsterFeatures();
      this.#buildSpells();
      this.#buildInventory();
      this.#buildConsumables();
      this.#buildConditions();
      this.#buildCombat();
      this.#buildUtility();
    }

    /**
     * Safely read a module setting with a fallback default
     */
    #getSetting(key, fallback) {
      try {
        return game.settings.get("token-action-hud-nimble", key);
      } catch (e) {
        return fallback;
      }
    }

    /**
     * Format a numeric modifier with an explicit sign
     */
    #formatMod(mod) {
      if (typeof mod !== "number" || Number.isNaN(mod)) return "";
      return mod >= 0 ? `+${mod}` : `${mod}`;
    }

    /**
     * Ability checks
     */
    #buildAbilities() {
      const abilities = this.system.abilities;
      if (!abilities) return;

      const actions = Object.values(ABILITIES)
        .filter((ability) => abilities[ability.id])
        .map((ability) => {
          const mod = abilities[ability.id]?.mod;
          const info = this.#formatMod(mod);
          return {
            id: `abilityCheck_${ability.id}`,
            name: coreModule.api.Utils.i18n(ability.name),
            encodedValue: ["abilityCheck", ability.id].join(this.delimiter),
            info1: info ? { text: info } : undefined,
          };
        });

      this.addActions(actions, { id: "abilities", type: "system" });
    }

    /**
     * Saving throws
     */
    #buildSavingThrows() {
      if (!this.showSavingThrows) return;
      const saves = this.system.savingThrows;
      if (!saves) return;

      const actions = Object.values(SAVING_THROWS)
        .filter((save) => saves[save.id])
        .map((save) => {
          const mod = saves[save.id]?.mod;
          const info = this.#formatMod(mod);
          return {
            id: `savingThrow_${save.id}`,
            name: coreModule.api.Utils.i18n(save.name),
            encodedValue: ["savingThrow", save.id].join(this.delimiter),
            info1: info ? { text: info } : undefined,
          };
        });

      this.addActions(actions, { id: "savingThrows", type: "system" });
    }

    /**
     * Skill checks (characters only)
     */
    #buildSkills() {
      const skills = this.system.skills;
      if (!skills) return;

      const actions = Object.values(SKILLS)
        .filter((skill) => skills[skill.id])
        .map((skill) => {
          const mod = skills[skill.id]?.mod;
          const info = this.#formatMod(mod);
          return {
            id: `skill_${skill.id}`,
            name: coreModule.api.Utils.i18n(skill.name),
            encodedValue: ["skill", skill.id].join(this.delimiter),
            info1: info ? { text: info } : undefined,
          };
        });

      this.addActions(actions, { id: "skills", type: "system" });
    }

    /**
     * Collect object items by objectType, honoring the equipped filter
     */
    #collectObjects(objectType) {
      const items = [];
      for (const item of this.items) {
        if (item.type !== "object") continue;
        if (item.system?.objectType !== objectType) continue;
        items.push(item);
      }
      return items;
    }

    /**
     * Build an action for an activatable item
     */
    #itemAction(item, actionType) {
      return {
        id: item.id,
        name: item.name,
        img: coreModule.api.Utils.getImage(item),
        encodedValue: [actionType, item.id].join(this.delimiter),
        tooltip: this.#getTooltip(item),
      };
    }

    /**
     * Extract the description HTML for an item, whatever its schema shape.
     */
    #getDescription(item) {
      const desc = item.system?.description;
      if (!desc) return "";
      if (typeof desc === "string") return desc;
      // Spell: baseEffect / higherLevelEffect / upcastEffect
      if (item.type === "spell") {
        return [desc.baseEffect, desc.higherLevelEffect, desc.upcastEffect]
          .filter((s) => s && s.trim())
          .join("<hr>");
      }
      // Object: public description
      return desc.public ?? "";
    }

    /**
     * Build a short subtitle line describing an item (type/school/properties).
     */
    #getSubtitle(item) {
      const sys = item.system ?? {};
      const parts = [];
      switch (item.type) {
        case "spell": {
          const tier = sys.tier ?? 0;
          if (this.#isUtilitySpell(item)) {
            parts.push(
              coreModule.api.Utils.i18n("tokenActionHud.nimble.spellUtility")
            );
          }
          parts.push(
            tier > 0
              ? game.i18n.format?.("tokenActionHud.nimble.tierShort", { tier }) ||
                  `T${tier}`
              : coreModule.api.Utils.i18n("tokenActionHud.nimble.cantrip")
          );
          if (sys.school) {
            const s = coreModule.api.Utils.i18n(
              `NIMBLE.spells.schools.${sys.school}`
            );
            parts.push(s.startsWith("NIMBLE.") ? sys.school : s);
          }
          break;
        }
        case "object": {
          const objType = sys.objectType;
          if (objType) {
            const s = coreModule.api.Utils.i18n(
              `NIMBLE.objectTypes.${objType}`
            );
            parts.push(s.startsWith("NIMBLE.") ? objType : s);
          }
          const props = sys.properties?.selected;
          if (Array.isArray(props) && props.length) parts.push(props.join(", "));
          break;
        }
        case "monsterFeature": {
          const subtype = sys.subtype;
          if (subtype) {
            const s = coreModule.api.Utils.i18n(
              `NIMBLE.monsterFeatureSubtypes.${subtype}`
            );
            parts.push(s.startsWith("NIMBLE.") ? subtype : s);
          }
          break;
        }
        case "feature": {
          if (sys.featureType) {
            const s = coreModule.api.Utils.i18n(
              `NIMBLE.featureTypes.${sys.featureType}`
            );
            parts.push(s.startsWith("NIMBLE.") ? sys.featureType : s);
          }
          break;
        }
      }
      return parts.filter(Boolean).join(" · ");
    }

    /**
     * Compose a rich HTML tooltip (title + subtitle + description) for an item.
     * Returns "" when there is nothing useful to show (core then falls back to
     * the action name).
     */
    #getTooltip(item) {
      const description = (this.#getDescription(item) ?? "").trim();
      const subtitle = this.#getSubtitle(item);
      if (!description && !subtitle) return "";

      const html = [
        `<h4 class="nimble-tah-title">${item.name}</h4>`,
        subtitle ? `<p class="nimble-tah-subtitle">${subtitle}</p>` : "",
        description
          ? `<div class="nimble-tah-description">${description}</div>`
          : "",
      ].join("");

      return { content: html, class: "nimble-tah-tooltip" };
    }

    /**
     * Weapons (object items with objectType "weapon")
     */
    #buildWeapons() {
      let weapons = this.#collectObjects("weapon");
      if (!this.showUnequippedItems) {
        weapons = weapons.filter((item) => item.system?.equipped);
      }
      if (weapons.length === 0) return;

      const actions = weapons.map((item) => {
        const action = this.#itemAction(item, "weapon");
        if (!item.system?.equipped) action.cssClass = "toggle";
        return action;
      });

      this.addActions(actions, { id: "weapons", type: "system" });
    }

    /**
     * Features (class/ancestry/background/boon features)
     */
    #buildFeatures() {
      const features = [];
      for (const item of this.items) {
        if (item.type !== "feature") continue;
        features.push(item);
      }
      if (features.length === 0) return;

      const actions = features.map((item) => this.#itemAction(item, "feature"));
      this.addActions(actions, { id: "features", type: "system" });
    }

    /**
     * Monster features, split by subtype into dedicated groups:
     * - "action"                -> Actions      (monsterFeatures group)
     * - "feature"               -> Passif       (monsterPassive group)
     * - "bloodied" / "lastStand" -> Aptitudes légendaires (monsterLegendary)
     * - "attackSequence"        -> hidden (not displayed)
     */
    #buildMonsterFeatures() {
      // Map each subtype to its target group. Subtypes absent from this map
      // (e.g. "attackSequence") are intentionally hidden.
      const SUBTYPE_GROUP = {
        action: "monsterFeatures",
        feature: "monsterPassive",
        bloodied: "monsterLegendary",
        lastStand: "monsterLegendary",
      };
      const LEGENDARY = new Set(["bloodied", "lastStand"]);

      const buckets = new Map();
      for (const item of this.items) {
        if (item.type !== "monsterFeature") continue;
        const groupId = SUBTYPE_GROUP[item.system?.subtype];
        if (!groupId) continue;
        if (!buckets.has(groupId)) buckets.set(groupId, []);
        buckets.get(groupId).push(item);
      }

      const toAction = (item) => {
        const action = this.#itemAction(item, "monsterFeature");
        const subtype = item.system?.subtype;
        // Only badge legendary items, where distinguishing bloodied vs last
        // stand is useful; the group name already conveys the rest.
        if (LEGENDARY.has(subtype)) {
          const label = coreModule.api.Utils.i18n(
            `NIMBLE.monsterFeatureSubtypes.${subtype}`
          );
          if (label && !label.startsWith("NIMBLE.")) {
            action.info1 = { text: label };
          }
        }
        return action;
      };

      for (const [groupId, items] of buckets) {
        this.addActions(items.map(toAction), { id: groupId, type: "system" });
      }
    }

    /**
     * Spells, split into subgroups of the "spells" tab:
     * Cantrips -> Utility -> Tier 1..9.
     *
     * "Utility" is a spell property (system.properties.selected contains
     * "utilitySpell"), not a tier: as on the character sheet, every utility
     * spell lands in that single group whatever its tier.
     */
    #buildSpells() {
      const CANTRIP_SORT = -2;
      const UTILITY_SORT = -1;

      // sort key -> { id, name, items }
      const buckets = new Map();
      const bucketFor = (sort, id, name) => {
        if (!buckets.has(sort)) buckets.set(sort, { id, name, items: [] });
        return buckets.get(sort);
      };

      for (const item of this.items) {
        if (item.type !== "spell") continue;
        const tier = item.system?.tier ?? 0;

        if (this.#isUtilitySpell(item)) {
          bucketFor(
            UTILITY_SORT,
            "spellsUtility",
            coreModule.api.Utils.i18n("tokenActionHud.nimble.spellUtility")
          ).items.push(item);
        } else if (tier > 0) {
          bucketFor(
            tier,
            `spellsTier${tier}`,
            game.i18n.format?.("tokenActionHud.nimble.spellTier", { tier }) ||
              `Tier ${tier}`
          ).items.push(item);
        } else {
          bucketFor(
            CANTRIP_SORT,
            "spellsCantrips",
            coreModule.api.Utils.i18n("tokenActionHud.nimble.spellCantrips")
          ).items.push(item);
        }
      }

      if (buckets.size === 0) return;

      // Target the "spells" tab itself: the tier groups become its list groups.
      // `level: 1` is required because getGroups() matches nestId by prefix —
      // without it the derived groups would match on the next build and end up
      // nested inside each other.
      const parentGroupData = { nestId: "spells", level: 1 };
      const sortedKeys = [...buckets.keys()].sort((a, b) => a - b);

      for (const key of sortedKeys) {
        const { id, name, items } = buckets.get(key);
        const groupData = { id, name, type: "system-derived" };
        this.addGroup(groupData, parentGroupData, true);

        const actions = items.map((item) => {
          const action = this.#itemAction(item, "spell");
          // The group name already conveys the tier, except for utility
          // spells, which are grouped out of their own tier.
          const tier = item.system?.tier ?? 0;
          if (this.#isUtilitySpell(item) && tier > 0) {
            action.info1 = {
              text:
                game.i18n.format?.("tokenActionHud.nimble.tierShort", {
                  tier,
                }) || `T${tier}`,
            };
          }
          return action;
        });

        this.addActions(actions, groupData);
      }
    }

    /**
     * Whether a spell carries the "utilitySpell" property
     */
    #isUtilitySpell(item) {
      const props = item.system?.properties?.selected;
      return Array.isArray(props) && props.includes("utilitySpell");
    }

    /**
     * Inventory (object items that are not weapons or consumables)
     */
    #buildInventory() {
      const items = [];
      for (const item of this.items) {
        if (item.type !== "object") continue;
        const objectType = item.system?.objectType;
        if (objectType === "weapon" || objectType === "consumable") continue;
        items.push(item);
      }
      if (items.length === 0) return;

      const actions = items.map((item) => {
        const action = this.#itemAction(item, "object");
        const qty = item.system?.quantity;
        if (typeof qty === "number" && qty !== 1) {
          action.info1 = { text: `×${qty}` };
        }
        return action;
      });

      this.addActions(actions, { id: "inventory", type: "system" });
    }

    /**
     * Consumables (object items with objectType "consumable")
     */
    #buildConsumables() {
      const items = this.#collectObjects("consumable");
      if (items.length === 0) return;

      const actions = items.map((item) => {
        const action = this.#itemAction(item, "object");
        const qty = item.system?.quantity;
        if (typeof qty === "number") {
          action.info1 = { text: `×${qty}` };
        }
        return action;
      });

      this.addActions(actions, { id: "consumables", type: "system" });
    }

    /**
     * Conditions / status effects (toggleable)
     */
    #buildConditions() {
      const statusEffects = CONFIG.statusEffects ?? [];
      if (statusEffects.length === 0) return;

      const activeStatuses = this.actor.statuses ?? new Set();

      const actions = [];
      for (const effect of statusEffects) {
        const id = effect.id;
        if (!id) continue;
        // Skip overlay-only / death markers handled elsewhere if desired
        const name = coreModule.api.Utils.i18n(
          effect.name || effect.label || id
        );
        const isActive = activeStatuses.has(id);
        actions.push({
          id: `condition_${id}`,
          name,
          img: coreModule.api.Utils.getImage(effect),
          cssClass: isActive ? "toggle active" : "toggle",
          encodedValue: ["condition", id].join(this.delimiter),
        });
      }

      if (actions.length === 0) return;
      actions.sort((a, b) => a.name.localeCompare(b.name));
      this.addActions(actions, { id: "conditions", type: "system" });
    }

    /**
     * Build a rich tooltip for a heroic action (title + Action/Réaction badge
     * + rules description), reusing the shared nimble-tah-tooltip styling.
     */
    #getHeroicTooltip(name, badge, descKey) {
      const description = coreModule.api.Utils.i18n(descKey);
      const html = [
        `<h4 class="nimble-tah-title">${name}</h4>`,
        `<p class="nimble-tah-subtitle">${badge}</p>`,
        description
          ? `<div class="nimble-tah-description">${description}</div>`
          : "",
      ].join("");
      return { content: html, class: "nimble-tah-tooltip" };
    }

    /**
     * Combat group: Nimble heroic actions & reactions (characters only).
     * Left-click routes to game.nimble.macros.activateHeroicActionMacro, which
     * mirrors the character sheet: "Déplacer"/"Évaluer" open the sheet to
     * confirm movement / pick an associated skill check, and the reactions
     * ("Défendre", "Interposer", "Attaque d'opportunité", "Aider") resolve
     * through chat.
     */
    #buildCombat() {
      if (this.actorType !== "character") return;

      const actionBadge = coreModule.api.Utils.i18n(
        "tokenActionHud.nimble.heroic.actionBadge"
      );
      const reactionBadge = coreModule.api.Utils.i18n(
        "tokenActionHud.nimble.heroic.reactionBadge"
      );

      const toAction = (entry, badge) => {
        const name = coreModule.api.Utils.i18n(entry.name);
        return {
          id: `heroic_${entry.kind}_${entry.id}`,
          name,
          img: entry.img,
          encodedValue: ["heroic", entry.id, entry.kind].join(this.delimiter),
          info1: { text: badge },
          tooltip: this.#getHeroicTooltip(name, badge, entry.desc),
        };
      };

      const actions = [
        ...HEROIC_ACTIONS.map((e) => toAction(e, actionBadge)),
        ...HEROIC_REACTIONS.map((e) => toAction(e, reactionBadge)),
      ];

      this.addActions(actions, { id: "combat", type: "system" });
    }

    /**
     * Utility group: initiative, hit dice (characters) and token actions
     * (toggle combat / visibility, formerly the "Jeton" subgroup).
     */
    #buildUtility() {
      const actions = [
        {
          id: "utility_initiative",
          name: coreModule.api.Utils.i18n("tokenActionHud.nimble.initiative"),
          encodedValue: ["utility", "initiative"].join(this.delimiter),
        },
      ];

      if (this.system.attributes?.hitDice || this.actorType === "character") {
        actions.push({
          id: "utility_hitDice",
          name: coreModule.api.Utils.i18n("tokenActionHud.nimble.hitDice"),
          encodedValue: ["utility", "hitDice"].join(this.delimiter),
        });
      }

      this.addActions(actions, { id: "utility", type: "system" });
      this.#buildTokenActions();
    }

    /**
     * Token actions moved out of the former "Jeton" subgroup into Utility:
     * toggle combat state (everyone) and toggle visibility (GM only). Labels
     * reflect the current token state, matching Token Action HUD Core.
     */
    #buildTokenActions() {
      const token = this.token;
      if (!token) return;

      const actions = [
        {
          id: "token_toggleCombat",
          name: coreModule.api.Utils.i18n(
            token.inCombat
              ? "tokenActionHud.removeFromCombat"
              : "tokenActionHud.addToCombat"
          ),
          encodedValue: ["utility", "toggleCombat"].join(this.delimiter),
        },
      ];

      if (game.user?.isGM) {
        const hidden = token.document?.hidden;
        actions.push({
          id: "token_toggleVisibility",
          name: coreModule.api.Utils.i18n(
            hidden
              ? "tokenActionHud.makeVisible"
              : "tokenActionHud.makeInvisible"
          ),
          encodedValue: ["utility", "toggleVisibility"].join(this.delimiter),
        });
      }

      this.addActions(actions, { id: "utility", type: "system" });
    }
  };
});
