import {
  adjustChargePool,
  createChargeAdjustmentCard,
  getChargePools,
  openChargesDialog,
} from "./charges.js";

export let RollHandler = null;

const ITEM_ACTION_TYPES = ["weapon", "spell", "feature", "monsterFeature", "object"];

Hooks.once("tokenActionHudCoreApiReady", async (coreModule) => {
  /**
   * Extends Token Action HUD Core's RollHandler class and handles action
   * events triggered when an action is clicked.
   */
  RollHandler = class RollHandler extends coreModule.api.RollHandler {
    /**
     * Handle action click
     * Called by Token Action HUD Core when an action is left or right-clicked
     * @override
     * @param {object} event        The event
     * @param {string} encodedValue The encoded value
     */
    async handleActionClick(event, encodedValue) {
      const delimiter = this.delimiter ?? "|";
      const [actionType, actionId, actionSubType] = encodedValue.split(delimiter);

      // Group attack: every selected monster makes the same attack and the
      // whole thing lands as one chat card. The payload is an item NAME, not
      // an id, since no two monsters share an item id; a name containing the
      // delimiter is rejoined rather than truncated.
      if (actionType === "group") {
        return this.#handleGroupAttack(encodedValue.split(delimiter).slice(1).join(delimiter));
      }

      // Heroic actions/reactions resolve through the system, which picks the
      // actor from the current speaker — dispatch once regardless of actor.
      if (actionType === "heroic") {
        return this.#handleHeroic(actionId, actionSubType);
      }

      if (!this.actor) {
        // No single actor: try each controlled token's actor
        for (const token of coreModule.api.Utils.getControlledTokens?.() ?? []) {
          const actor = token.actor;
          if (actor)
            await this.#handle(actor, token, actionType, actionId, event);
        }
        return;
      }

      await this.#handle(this.actor, this.token, actionType, actionId, event);
    }

    /**
     * Hand a group attack to nimble-qol, which owns the rolling and the card.
     *
     * Falling back to one activation per token would defeat the point: the
     * seven cards this replaces are exactly what the gesture exists to avoid.
     * So without nimble-qol it says so and does nothing, which is honest.
     */
    async #handleGroupAttack(actionName) {
      const api = game.modules.get("nimble-qol")?.api?.groupAttack;
      if (typeof api?.attack !== "function") {
        ui.notifications?.warn(
          coreModule.api.Utils.i18n("tokenActionHud.nimble.groupAttackMissing")
        );
        return;
      }

      const tokens = coreModule.api.Utils.getControlledTokens?.() ?? [];
      return api.attack(tokens, actionName);
    }

    /**
     * Dispatch a single actor's action
     */
    async #handle(actor, token, actionType, actionId, event) {
      // Determine roll options from key modifiers (advantage / disadvantage)
      const rollOptions = this.#getRollOptions(event);

      switch (actionType) {
        case "savingThrow":
          return actor.rollSavingThrowToChat?.(actionId, rollOptions);

        case "skill":
          return actor.rollSkillCheckToChat?.(actionId, rollOptions);

        case "condition":
          return this.#toggleCondition(actor, actionId);

        case "charges":
          return this.#handleCharges(actor, actionId, event);

        case "utility":
          return this.#handleUtility(actor, token, actionId, rollOptions);

        default:
          if (ITEM_ACTION_TYPES.includes(actionType)) {
            return this.#handleItem(actor, actionId, event);
          }
      }
    }

    /**
     * Build roll options from keyboard modifiers.
     * Ctrl/Meta -> advantage, Shift/Alt -> disadvantage, none -> normal.
     */
    #getRollOptions(event) {
      const options = {};
      if (event?.ctrlKey || event?.metaKey) {
        options.rollMode = CONFIG.NIMBLE?.ROLL_MODE?.ADVANTAGE ?? 1;
      } else if (event?.shiftKey || event?.altKey) {
        options.rollMode = CONFIG.NIMBLE?.ROLL_MODE?.DISADVANTAGE ?? -1;
      }
      return options;
    }

    /**
     * Handle an item action: right-click opens the sheet, left-click activates.
     *
     * Activation options depend on the actor type:
     * - Characters (players): the Nimble activation dialog (advantage /
     *   disadvantage picker) is shown by default. Holding Shift fast-forwards
     *   the base attack without the dialog.
     * - Monsters (npc / minion / soloMonster): the roll is fast-forwarded and
     *   hidden (whispered to GMs) by default. Holding Alt makes it public.
     */
    async #handleItem(actor, itemId, event) {
      const item = actor.items.get(itemId);
      if (!item) return;

      if (this.isRenderItem()) {
        return this.renderItem(actor, itemId);
      }

      const options = {};
      if (actor.type === "character") {
        // Shift skips the dialog and rolls the base attack directly.
        if (event?.shiftKey) options.fastForward = true;
      } else {
        // Monster attacks: fast-forward and hide the roll unless Alt is held.
        options.fastForward = true;
        options.rollHidden = !event?.altKey;
      }

      if (typeof actor.activateItem === "function") {
        return actor.activateItem(itemId, options);
      }
      if (typeof item.activate === "function") {
        return item.activate(options);
      }
      return item.sheet?.render(true);
    }

    /**
     * Toggle a status effect / condition on the actor.
     */
    async #toggleCondition(actor, conditionId) {
      if (typeof actor.toggleStatusEffect !== "function") return;
      const active = actor.statuses?.has(conditionId);
      await actor.toggleStatusEffect(conditionId, { active: !active });
    }

    /**
     * Handle a charge pool action.
     *
     * Left click adds a charge, right click removes one, any modifier opens the
     * charge configuration popup (set an exact value, fill, empty, save).
     * Every actual change is announced in chat with the system's own charge
     * card, exactly as the sheet does. Reaching the max (or zero) changes
     * nothing and stays silent: the counter on the button already says so.
     */
    async #handleCharges(actor, poolId, event) {
      const pool = getChargePools(actor).find((entry) => entry.id === poolId);
      if (!pool) return;

      const hasModifier =
        event?.shiftKey || event?.ctrlKey || event?.metaKey || event?.altKey;
      if (hasModifier) {
        return openChargesDialog(actor, pool.sourceItemId, pool.id);
      }

      const change = await adjustChargePool(
        actor,
        poolId,
        "delta",
        this.isRightClick ? -1 : 1
      );
      if (!change || change.newValue === change.previousValue) return;

      return createChargeAdjustmentCard(actor, change.pool.sourceItemName, [
        change,
      ]);
    }

    /**
     * Handle utility actions.
     */
    async #handleUtility(actor, token, actionId, rollOptions) {
      switch (actionId) {
        case "initiative":
          if (typeof actor.rollInitiativeToChat === "function") {
            return actor.rollInitiativeToChat(rollOptions);
          }
          return actor.rollInitiative?.({ createCombatants: true });

        case "fieldRest":
          return actor.triggerRest?.({ restType: "field" });

        case "safeRest":
          return actor.triggerRest?.({ restType: "safe" });

        case "toggleCombat":
          return this.#toggleCombat(token);

        case "toggleVisibility":
          return this.#toggleVisibility(token);

        case "currencyConvert":
          return game.modules.get("nimble-qol")?.api?.openConverter?.(actor);

        case "currencyEarnSpend":
          return game.modules.get("nimble-qol")?.api?.openPurse?.(actor);

        case "currencySend":
          return game.modules.get("nimble-qol")?.api?.openShare?.(actor);
      }
    }

    /**
     * Toggle the token's combat state (add to / remove from the tracker).
     */
    async #toggleCombat(token) {
      const doc =
        token?.document ??
        coreModule.api.Utils.getFirstControlledToken?.()?.document;
      return doc?.toggleCombatant?.();
    }

    /**
     * Toggle the token's visibility (GM only).
     */
    async #toggleVisibility(token) {
      if (!game.user?.isGM) return;
      const doc =
        token?.document ??
        coreModule.api.Utils.getFirstControlledToken?.()?.document;
      if (!doc) return;
      return doc.update({ hidden: !doc.hidden });
    }

    /**
     * Trigger a Nimble heroic action/reaction via the system macro API.
     * The system resolves the acting character from the current speaker and
     * handles dialogs, skill selection and chat output.
     */
    async #handleHeroic(actionId, actionSubType) {
      const macro = game.nimble?.macros?.activateHeroicActionMacro;
      if (typeof macro !== "function") {
        ui.notifications?.warn(
          "Nimble: API des actions héroïques introuvable."
        );
        return;
      }
      return macro(actionId, actionSubType ?? "action");
    }
  };
});
