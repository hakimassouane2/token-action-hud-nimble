import { SAVING_THROWS, SKILLS } from "./constants.js";
import { getChargePools, getPoolBadge } from "./charges.js";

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
      // No single actor means several tokens are selected. Token Action HUD
      // Core still fills this.tokens, so the HUD has something to offer: the
      // attacks every selected monster shares, played as one group attack.
      if (!this.actor) return this.#buildGroupAttacks();

      this.actorType = this.actor.type;
      this.system = this.actor.system ?? {};

      // Sorted item collection (sortItemsByName returns a Map; we want item objects)
      this.items = [
        ...coreModule.api.Utils.sortItemsByName(this.actor.items).values(),
      ];

      // Settings (read from this module's namespace)
      this.showUnequippedItems = this.#getSetting("showUnequippedItems", true);
      this.showSavingThrows = this.#getSetting("showSavingThrows", true);

      // enrichHTML is async, tooltips are built synchronously: resolve every
      // description up front and let #getTooltip read the cache.
      await this.#enrichDescriptions();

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
     * Actions offered when SEVERAL tokens are selected.
     *
     * A HUD that reads "Multiple" and shows nothing is the reason this exists.
     * With seven bandits selected, the useful offer is not seven sheets, it is
     * the one attack all seven can make, resolved into a single chat card.
     *
     * The matching and the rolling both live in nimble-qol, whose group attack
     * owns that logic and the card it produces; without that module the HUD
     * simply stays empty in multi-selection, exactly as it did before.
     *
     * Everything lands in the "monster features" group, whatever the item type
     * behind it. In multi-selection the HUD is not describing one sheet any
     * more, it is offering what the band can do, and splitting that across
     * weapons / features / spells would scatter three entries over three tabs.
     */
    async #buildGroupAttacks() {
      const tokens = this.tokens ?? [];
      if (tokens.length < 2) return;

      const api = game.modules.get("nimble-qol")?.api?.groupAttack;
      if (typeof api?.actions !== "function") return;

      const shared = api.actions(tokens);
      if (shared.length === 0) return;

      const tooltip = coreModule.api.Utils.i18n(
        "tokenActionHud.nimble.groupAttackHint"
      );

      const actions = shared.map((entry) => ({
        id: `groupAttack_${entry.key}`,
        name: entry.name,
        img: entry.img,
        encodedValue: ["group", entry.name].join(this.delimiter),
        info1: { text: `x${tokens.length}` },
        tooltip,
      }));

      this.addActions(actions, { id: "monsterFeatures", type: "system" });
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
     * Enrich every item description once per build.
     *
     * Descriptions may contain content links, inline rolls and, on monsters,
     * the scaling references of nimble-monster-builder (@dc, @level,
     * @strongDamage...). Those are resolved by enrichers at display time only,
     * so raw HTML shows the token itself. `relativeTo` gives the enricher the
     * owning item (hence the actor), and `rollData` carries the resolved
     * references the system injects into getRollData().
     */
    async #enrichDescriptions() {
      this.enrichedDescriptions = new Map();

      const rollData = this.actor.getRollData?.() ?? {};
      const enrichHTML =
        foundry.applications.ux?.TextEditor?.implementation?.enrichHTML;
      if (typeof enrichHTML !== "function") return;

      await Promise.all(
        this.items.map(async (item) => {
          const raw = (this.#getDescription(item) ?? "").trim();
          if (!raw) return;
          try {
            const html = await enrichHTML(raw, {
              secrets: false,
              rollData,
              relativeTo: item,
            });
            this.enrichedDescriptions.set(item.id, html);
          } catch (e) {
            // A broken description must not take the whole HUD down; the raw
            // text stays available as a fallback in #getTooltip.
            console.error(
              `token-action-hud-nimble | enrichissement de « ${item.name} » échoué`,
              e
            );
          }
        })
      );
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
    #getTooltip(item, badge) {
      const description = (
        this.enrichedDescriptions?.get(item.id) ??
        this.#getDescription(item) ??
        ""
      ).trim();
      const subtitle = this.#getSubtitle(item);
      if (!description && !subtitle) return "";

      const html = [
        // A badge (a charge counter, say) rides at the right of the title line.
        badge
          ? `<header class="nimble-tah-title-row"><h4 class="nimble-tah-title">${item.name}</h4>${badge}</header>`
          : `<h4 class="nimble-tah-title">${item.name}</h4>`,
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
     * Utility tab, organised into runtime-derived subgroups so each item lands
     * under a self-explanatory heading instead of one flat list:
     *   - Charges   : the actor's rechargeable pools
     *   - Combat    : initiative + join/leave the encounter
     *   - Jeton     : visibility toggle (GM only)
     *   - Inventaire: the nimble-qol currency windows
     *   - Repos     : field rest / safe rest (kept last, characters only)
     *
     * Subgroups are added via addGroup (like the spells tab) rather than
     * declared statically in defaults.js: derived groups are appended to the
     * tab at build time, so they appear even for users whose saved HUD layout
     * predates this change (a static group would need a layout reset to show).
     * Every action carries a Foundry core `icons/svg/*` image, matching the
     * icon treatment of the other sections (weapons, heroic actions…).
     */
    #buildUtility() {
      const i18n = (key) => coreModule.api.Utils.i18n(key);
      const parent = { nestId: "utility", level: 1 };
      const token = this.token;

      // Append a subgroup under the utility tab, skipping it when it is empty
      // (e.g. no token controlled, or nimble-qol inactive).
      const addSubgroup = (id, name, actions) => {
        if (actions.length === 0) return;
        const groupData = { id, name, type: "system-derived" };
        this.addGroup(groupData, parent, true);
        this.addActions(actions, groupData);
      };

      /* --- Charges: rechargeable pools, adjustable without the sheet ------ */
      addSubgroup(
        "utilityCharges",
        i18n("tokenActionHud.nimble.utilityCharges"),
        this.#chargeActions()
      );

      /* --- Combat: initiative + join/leave the encounter ------------------ */
      const combat = [
        {
          id: "utility_initiative",
          name: i18n("tokenActionHud.nimble.initiative"),
          img: "icons/sundries/gaming/dice-runed-brown.webp",
          encodedValue: ["utility", "initiative"].join(this.delimiter),
        },
      ];
      if (token) {
        combat.push({
          id: "token_toggleCombat",
          name: i18n(
            token.inCombat
              ? "tokenActionHud.removeFromCombat"
              : "tokenActionHud.addToCombat"
          ),
          img: token.inCombat
            ? "icons/skills/movement/figure-running-gray.webp"
            : "icons/skills/melee/hand-grip-sword-orange.webp",
          encodedValue: ["utility", "toggleCombat"].join(this.delimiter),
        });
      }
      addSubgroup("utilityCombat", i18n("tokenActionHud.nimble.utilityCombat"), combat);

      /* --- Jeton: visibility toggle (GM only) ----------------------------- */
      const tokenActions = [];
      if (token && game.user?.isGM) {
        const hidden = token.document?.hidden;
        tokenActions.push({
          id: "token_toggleVisibility",
          name: i18n(
            hidden ? "tokenActionHud.makeVisible" : "tokenActionHud.makeInvisible"
          ),
          // Reflect the resulting state: reveal a hidden token, or hide a visible one.
          img: hidden
            ? "icons/creatures/eyes/human-single-blue.webp"
            : "modules/plutonium/media/icon/spell/phb-see-invisibility.webp",
          encodedValue: ["utility", "toggleVisibility"].join(this.delimiter),
        });
      }
      addSubgroup("utilityToken", i18n("tokenActionHud.nimble.utilityToken"), tokenActions);

      /* --- Inventaire: nimble-qol currency windows ------------------------ */
      addSubgroup(
        "utilityInventory",
        i18n("tokenActionHud.nimble.inventory"),
        this.#currencyActions()
      );

      /* --- Repos: field rest / safe rest (characters only, kept last) ----- */
      const rest = [];
      if (this.actorType === "character") {
        rest.push(
          {
            id: "utility_fieldRest",
            name: i18n("tokenActionHud.nimble.fieldRest"),
            img: "icons/environment/settlement/tent.webp",
            encodedValue: ["utility", "fieldRest"].join(this.delimiter),
          },
          {
            id: "utility_safeRest",
            name: i18n("tokenActionHud.nimble.safeRest"),
            img: "icons/environment/settlement/house-farmland.webp",
            encodedValue: ["utility", "safeRest"].join(this.delimiter),
          }
        );
      }
      addSubgroup("utilityRest", i18n("tokenActionHud.nimble.utilityRest"), rest);
    }

    /**
     * Charge pool actions (characters only).
     *
     * Nimble stores every rechargeable pool (Ferveur, Dés de Combat…) in
     * `flags.nimble.chargePools`, so the HUD can list them without opening the
     * sheet. Left click adds a charge, right click removes one, Shift+click
     * opens the charge configuration popup: the common case stays one click,
     * the full editor is one modifier away.
     *
     * @returns {Array<object>} HUD actions (possibly empty).
     */
    #chargeActions() {
      if (this.actorType !== "character" || !this.actor?.isOwner) return [];

      const i18n = (key) => coreModule.api.Utils.i18n(key);
      const pools = getChargePools(this.actor);
      if (pools.length === 0) return [];

      return pools.map((pool) => {
        const item = this.actor.items.get(pool.sourceItemId);

        // Same three-state colouring as the pills on the character sheet.
        let state = "partial";
        if (pool.current >= pool.max) state = "full";
        else if (pool.current <= 0) state = "empty";

        return {
          id: `charges_${pool.id}`,
          name: pool.label,
          img: item ? coreModule.api.Utils.getImage(item) : undefined,
          icon1: pool.icon ? `<i class="${pool.icon}"></i>` : undefined,
          info1: {
            text: `${pool.current}/${pool.max}`,
            class: `tah-charges tah-charges--${state}`,
          },
          // Item tooltip with the charge counter, then the click hint.
          tooltip: this.#chargeTooltip(
            item,
            pool,
            i18n("tokenActionHud.nimble.charges.hint")
          ),
          encodedValue: ["charges", pool.id].join(this.delimiter),
        };
      });
    }

    /**
     * The granting item's tooltip with the charge counter pinned at the right
     * of its title line, then the HUD's click hint. An item with nothing to say
     * (no subtitle, no description) leaves no title line to hang the counter
     * on, so the pool leads with its own.
     */
    #chargeTooltip(item, pool, hint) {
      const badge = getPoolBadge(pool);
      const base = item ? this.#getTooltip(item, badge) : "";
      const hintHtml = `<p class="tah-charge-tooltip__hint">${hint}</p>`;

      if (base) {
        return {
          content: `${base.content}${hintHtml}`,
          class: `${base.class} tah-charge-tooltip`,
        };
      }

      const header = `<header class="nimble-tah-title-row"><h4 class="nimble-tah-title">${pool.label}</h4>${badge}</header>`;
      return {
        content: `${header}${hintHtml}`,
        class: "nimble-tah-tooltip tah-charge-tooltip",
      };
    }

    /**
     * Nimble QOL currency actions (characters only): open the very same
     * converter / earn-spend / transfer windows as the character sheet, so a
     * player can reach them from the HUD without opening the sheet and diving
     * into the inventory tab.
     *
     * These require the companion "nimble-qol" module (whose ready hook exposes
     * the API on `game.modules.get("nimble-qol").api`) and mirror the exact
     * conditions under which that module shows its own sheet buttons: owned
     * player characters, merchants excluded, each gated on the matching
     * visibility setting so toggling a feature off hides it in both places.
     *
     * @returns {Array<object>} HUD actions (possibly empty).
     */
    #currencyActions() {
      if (this.actorType !== "character" || !this.actor?.isOwner) return [];

      const qol = game.modules.get("nimble-qol");
      if (!qol?.active || !qol.api) return [];

      // Merchants have their own shop flow; exclude them as the sheet buttons do.
      if (this.actor.getFlag("nimble-qol", "isMerchant")) return [];

      // A missing setting defaults to visible, matching the module's own default.
      const qolSetting = (key) => {
        try {
          return game.settings.get("nimble-qol", key);
        } catch (e) {
          return true;
        }
      };

      const entries = [
        { setting: "showCurrencyButton", id: "currency_convert", action: "currencyConvert", name: "tokenActionHud.nimble.qol.convert", img: "icons/containers/bags/coinpouch-gold-red.webp" },
        { setting: "showGrantButton", id: "currency_earnSpend", action: "currencyEarnSpend", name: "tokenActionHud.nimble.qol.earnSpend", img: "modules/pf2e-abomination-vaults/assets/journal-images/icons/treasure/coin-pouch.webp" },
        { setting: "showShareButton", id: "currency_send", action: "currencySend", name: "tokenActionHud.nimble.qol.send", img: "modules/plutonium/media/icon/spell/xge-life-transference.webp" },
      ];

      return entries
        .filter((entry) => qolSetting(entry.setting))
        .map((entry) => ({
          id: entry.id,
          name: coreModule.api.Utils.i18n(entry.name),
          img: entry.img,
          encodedValue: ["utility", entry.action].join(this.delimiter),
        }));
    }
  };
});
