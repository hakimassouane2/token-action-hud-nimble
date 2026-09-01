/**
 * Nimble charge pools, reached without any system internals.
 *
 * The system materialises every pool in `flags.nimble.chargePools`, fully
 * denormalised: on the source item (keyed by pool identifier) for item-scoped
 * pools, and on the actor (keyed by `actor:<identifier>`) for actor-scoped
 * ones. Each entry already carries label / current / max / icon, so reading
 * and writing charges is plain flag work.
 *
 * The system's own `ConfigureChargesDialog` is an internal Svelte component
 * mounted through a private dialog class, inside a bundle whose filename
 * carries a build hash. It cannot be imported, so the popup is rebuilt here:
 * same markup, same behaviour, same chat output.
 */

const SYSTEM_ID = "nimble";
const FLAG_PATH = `flags.${SYSTEM_ID}.chargePools`;
const ACTOR_POOL_PREFIX = "actor:";
const DEFAULT_POOL_ICON = "fa-solid fa-bolt";

/* -------------------------------------------------------------------------- */
/*  Reading                                                                    */
/* -------------------------------------------------------------------------- */

function toInteger(value) {
  const number = Number(value);
  if (!Number.isFinite(number)) return 0;
  return Math.trunc(number);
}

function clampToMax(current, max) {
  return Math.min(Math.max(0, current), Math.max(0, max));
}

function normalizeIcon(icon) {
  if (typeof icon !== "string") return null;
  const trimmed = icon.trim();
  return trimmed.length > 0 ? trimmed : null;
}

/**
 * The raw `flags.nimble.chargePools` record of a document, or an empty object.
 */
function readPoolRecord(document) {
  const raw = foundry.utils.getProperty(document, FLAG_PATH);
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
  return raw;
}

function normalizePool(id, raw, context) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;

  const identifier = String(raw.identifier ?? id).trim();
  if (identifier.length < 1) return null;

  const max = Math.max(0, toInteger(raw.max));
  const label =
    (typeof raw.label === "string" && raw.label.trim()) ||
    context.sourceItemName ||
    identifier;

  return {
    id,
    identifier,
    scope: context.scope,
    sourceItemId: context.sourceItemId,
    sourceItemName: context.sourceItemName,
    label,
    current: clampToMax(Math.max(0, toInteger(raw.current)), max),
    max,
    icon: normalizeIcon(raw.icon),
  };
}

/**
 * Every charge pool of an actor, sorted by label like the character sheet.
 *
 * @param {Actor} actor
 * @returns {Array<object>} Pool states (possibly empty).
 */
export function getChargePools(actor) {
  if (actor?.type !== "character") return [];

  const pools = [];

  // Actor-scoped pools live on the actor, under an `actor:` prefixed key.
  for (const [poolId, raw] of Object.entries(readPoolRecord(actor))) {
    if (!poolId.startsWith(ACTOR_POOL_PREFIX)) continue;
    const sourceItemId = String(raw?.sourceItemId ?? "");
    const pool = normalizePool(poolId, raw, {
      scope: "actor",
      sourceItemId,
      sourceItemName:
        actor.items.get(sourceItemId)?.name ??
        String(raw?.sourceItemName ?? actor.name ?? ""),
    });
    if (pool) pools.push(pool);
  }

  // Item-scoped pools live on their source item, keyed by identifier.
  for (const item of actor.items) {
    for (const [identifier, raw] of Object.entries(readPoolRecord(item))) {
      const pool = normalizePool(identifier, raw, {
        scope: "item",
        sourceItemId: item.id,
        sourceItemName: item.name ?? "",
      });
      if (pool) pools.push(pool);
    }
  }

  return pools.sort((a, b) => a.label.localeCompare(b.label));
}

/**
 * The pools granted by a single item (both scopes).
 */
export function getChargePoolsForItem(actor, itemId, pools) {
  const available = pools ?? getChargePools(actor);
  return available.filter((pool) => pool.sourceItemId === itemId);
}

/* -------------------------------------------------------------------------- */
/*  Tooltip                                                                    */
/* -------------------------------------------------------------------------- */

/**
 * The pool's counter as the red tag the sheet shows on its pill tooltips.
 * Meant to sit at the right of a tooltip's title line.
 */
export function getPoolBadge(pool) {
  return `<span class="nimble-tooltip__tag nimble-tooltip__tag--item">${pool.current}/${pool.max}</span>`;
}

/* -------------------------------------------------------------------------- */
/*  Writing                                                                    */
/* -------------------------------------------------------------------------- */

/**
 * Write a new `current` back into the flags, mirroring the system's own write:
 * the whole pool record is rewritten and `skipChargePoolSync` is passed so the
 * system's sync hooks stay out of the way (they would only recompute the very
 * value we just set).
 */
async function persistPoolCurrent(actor, pool, current) {
  const document =
    pool.scope === "actor" ? actor : actor.items.get(pool.sourceItemId);
  if (!document) return false;

  const key = pool.scope === "actor" ? pool.id : pool.identifier;
  const record = foundry.utils.deepClone(readPoolRecord(document));
  if (!record[key]) return false;

  record[key] = { ...record[key], current };

  await document.update(
    { [FLAG_PATH]: record },
    { [SYSTEM_ID]: { skipChargePoolSync: true } }
  );
  return true;
}

/**
 * Re-emit the system's own charge hooks so anything listening (macros, other
 * modules) sees a manual adjustment from the HUD exactly as one from the sheet.
 */
function emitChargeHooks(actor, pool, previousValue, newValue) {
  const recovery = [
    {
      poolId: pool.id,
      poolLabel: pool.label,
      previousValue,
      newValue,
      recoveredAmount: newValue - previousValue,
    },
  ];

  Hooks.call(`${SYSTEM_ID}.chargePool.recovered`, {
    actor,
    trigger: "manual",
    recovery,
  });

  Hooks.call(`${SYSTEM_ID}.chargePool.changed`, {
    actor,
    poolId: pool.id,
    poolLabel: pool.label,
    previousValue,
    newValue,
    maxValue: pool.max,
    reason: "adjust",
    trigger: "manual",
  });
}

/**
 * Adjust a pool and persist it.
 *
 * @param {Actor}  actor
 * @param {string} poolId
 * @param {"set"|"delta"|"max"|"empty"} mode
 * @param {number} [value] Used by "set" (target) and "delta" (signed step).
 * @returns {Promise<object|null>} `{ pool, previousValue, newValue }`, or null.
 */
export async function adjustChargePool(actor, poolId, mode, value = 0) {
  const pool = getChargePools(actor).find((entry) => entry.id === poolId);
  if (!pool) return null;

  const previousValue = pool.current;
  let newValue;
  switch (mode) {
    case "max":
      newValue = pool.max;
      break;
    case "empty":
      newValue = 0;
      break;
    case "set":
      newValue = clampToMax(Math.max(0, toInteger(value)), pool.max);
      break;
    default:
      newValue = clampToMax(previousValue + toInteger(value), pool.max);
  }

  if (newValue === previousValue) return { pool, previousValue, newValue };
  if (!(await persistPoolCurrent(actor, pool, newValue))) return null;

  emitChargeHooks(actor, pool, previousValue, newValue);
  return { pool, previousValue, newValue };
}

/**
 * The system's `chargeAdjustment` chat card, rebuilt field for field so a HUD
 * adjustment reads exactly like a sheet one in the log.
 */
export async function createChargeAdjustmentCard(actor, itemName, changes) {
  if (changes.length < 1) return;

  await ChatMessage.create({
    author: game.user?.id,
    speaker: ChatMessage.getSpeaker({ actor }),
    type: "chargeAdjustment",
    system: {
      actorName: actor.name,
      actorType: actor.type,
      image: actor.img,
      permissions: actor.ownership?.[game.user?.id ?? ""] ?? 0,
      rollMode: 0,
      itemName,
      pools: changes.map((change) => ({
        label: change.pool.label,
        previousValue: change.previousValue,
        newValue: change.newValue,
        icon: change.pool.icon ?? undefined,
      })),
    },
  });
}

/* -------------------------------------------------------------------------- */
/*  Dialog                                                                     */
/* -------------------------------------------------------------------------- */

function poolColor(current, max) {
  if (current >= max) return "var(--nimble-charge-color-full)";
  if (current <= 0) return "var(--nimble-charge-color-empty)";
  return "var(--nimble-charge-color-partial)";
}

let ChargesDialog = null;

/**
 * Build the dialog class lazily: `foundry.applications` only exists once the
 * Foundry globals are in place, which is not guaranteed at import time.
 */
function getChargesDialogClass() {
  if (ChargesDialog) return ChargesDialog;

  const { ApplicationV2 } = foundry.applications.api;

  ChargesDialog = class NimbleChargesDialog extends ApplicationV2 {
    /** Open dialogs by id, so a second click focuses instead of stacking */
    static #open = new Map();

    #actor;

    #itemId;

    /** Shown alone when the source item cannot be resolved */
    #fallbackPoolId;

    /** Pending values, keyed by pool id: nothing is written before "save" */
    #values = new Map();

    /** Per-pool DOM handles, refreshed in place to preserve input focus */
    #cards = new Map();

    constructor(actor, itemId, fallbackPoolId, options = {}) {
      const item = actor.items.get(itemId);
      const title =
        item?.name ??
        getChargePools(actor).find((pool) => pool.id === fallbackPoolId)
          ?.label ??
        game.i18n.localize("NIMBLE.charges.unknownItem");

      super(
        foundry.utils.mergeObject(options, {
          window: {
            title: `${game.i18n.localize("NIMBLE.charges.configure")}: ${title}`,
            icon: "fa-solid fa-bolt",
            resizable: false,
          },
          position: { width: 360, height: "auto" },
        })
      );

      this.#actor = actor;
      this.#itemId = itemId;
      this.#fallbackPoolId = fallbackPoolId;
    }

    static DEFAULT_OPTIONS = {
      // `nimble-sheet` pulls in the system's dialog chrome and button styling.
      classes: ["nimble-sheet", "tah-nimble-charges"],
      tag: "div",
    };

    /**
     * Focus an already open dialog for this item, or render a new one.
     */
    static open(actor, itemId, fallbackPoolId) {
      // Pool ids may carry an "actor:" prefix; keep the element id selectable.
      const suffix = String(itemId || fallbackPoolId || "").replace(
        /[^A-Za-z0-9_-]/g,
        "-"
      );
      const uniqueId = `tah-nimble-charges-${actor.id}-${suffix}`;
      const existing = NimbleChargesDialog.#open.get(uniqueId);
      if (existing?.rendered) {
        existing.bringToFront();
        return existing;
      }

      const dialog = new NimbleChargesDialog(actor, itemId, fallbackPoolId, {
        id: uniqueId,
      });
      NimbleChargesDialog.#open.set(uniqueId, dialog);
      dialog.render(true);
      return dialog;
    }

    /**
     * Every pool of the source item, as the sheet shows them. An orphaned pool
     * (its granting item is gone) falls back to showing just itself.
     */
    get pools() {
      const all = getChargePools(this.#actor);
      const forItem = getChargePoolsForItem(this.#actor, this.#itemId, all);
      if (forItem.length > 0) return forItem;
      return all.filter((pool) => pool.id === this.#fallbackPoolId);
    }

    async close(options) {
      NimbleChargesDialog.#open.delete(this.id);
      return super.close(options);
    }

    async _renderHTML() {
      return this.#buildContent();
    }

    _replaceHTML(result, content) {
      content.replaceChildren(result);
    }

    /* --- Markup ---------------------------------------------------------- */

    #buildContent() {
      const pools = this.pools;
      const fragment = document.createDocumentFragment();
      this.#cards.clear();

      const body = document.createElement("article");
      body.classList.add("nimble-sheet__body", "tah-nimble-charges-dialog");
      fragment.append(body);

      if (pools.length < 1) {
        const empty = document.createElement("p");
        empty.classList.add("charges-empty");
        empty.textContent = game.i18n.localize("NIMBLE.charges.noPoolsForItem");
        body.append(empty);
        return fragment;
      }

      const list = document.createElement("div");
      list.classList.add("charges-list");
      body.append(list);

      for (const pool of pools) {
        if (!this.#values.has(pool.id)) this.#values.set(pool.id, pool.current);
        list.append(this.#buildCard(pool));
      }

      fragment.append(this.#buildFooter());
      return fragment;
    }

    #buildCard(pool) {
      const card = document.createElement("div");
      card.classList.add("charge-pool-card");

      /* Header: icon + pool label */
      const header = document.createElement("div");
      header.classList.add("charge-pool-card__header");
      const icon = document.createElement("i");
      icon.className = `${pool.icon ?? DEFAULT_POOL_ICON} charge-pool-card__icon`;
      icon.setAttribute("aria-hidden", "true");
      const label = document.createElement("span");
      label.classList.add("charge-pool-card__label");
      label.textContent = pool.label;
      header.append(icon, label);

      /* Current value: minus / editable value / plus */
      const current = document.createElement("div");
      current.classList.add("charge-pool-card__current");

      const minus = this.#stepButton(pool, -1, "minus");
      const plus = this.#stepButton(pool, 1, "plus");

      const value = document.createElement("button");
      value.type = "button";
      value.classList.add(
        "charge-pool-card__value",
        "charge-pool-card__value--button"
      );
      value.setAttribute(
        "aria-label",
        game.i18n.format("NIMBLE.charges.editCurrent", { pool: pool.label })
      );
      value.addEventListener("click", () => this.#startEditing(pool));

      current.append(minus, value, plus);

      /* Actions: set to max / empty */
      const actions = document.createElement("div");
      actions.classList.add("charge-pool-card__actions");
      actions.append(
        this.#presetButton(pool, "max"),
        this.#presetButton(pool, "empty")
      );

      /* Source item */
      const source = document.createElement("div");
      source.classList.add("charge-pool-card__source");
      const sourceLabel = document.createElement("span");
      sourceLabel.classList.add("charge-pool-card__source-label");
      sourceLabel.textContent = `${game.i18n.localize("NIMBLE.charges.source")}:`;
      const sourceName = document.createElement("span");
      sourceName.classList.add("charge-pool-card__source-name");
      sourceName.textContent = pool.sourceItemName;
      source.append(sourceLabel, sourceName);

      card.append(header, current, actions, source);

      this.#cards.set(pool.id, { pool, current, value, minus, plus });
      this.#refreshCard(pool.id);
      return card;
    }

    #stepButton(pool, delta, variant) {
      const key =
        delta < 0 ? "NIMBLE.charges.decreaseOne" : "NIMBLE.charges.increaseOne";
      const button = document.createElement("button");
      button.type = "button";
      button.classList.add(
        "charge-pool-card__btn",
        `charge-pool-card__btn--${variant}`
      );
      button.setAttribute("aria-label", game.i18n.localize(key));
      button.title = game.i18n.localize(key);
      button.innerHTML = `<i class="fa-solid fa-${variant}"></i>`;
      button.addEventListener("click", () => this.#step(pool, delta));
      return button;
    }

    #presetButton(pool, preset) {
      const isMax = preset === "max";
      const button = document.createElement("button");
      button.type = "button";
      button.classList.add(
        "charge-pool-card__btn",
        `charge-pool-card__btn--${preset}`
      );
      button.textContent = game.i18n.localize(
        isMax ? "NIMBLE.charges.max" : "NIMBLE.charges.empty"
      );
      button.setAttribute(
        "aria-label",
        game.i18n.format(
          isMax
            ? "NIMBLE.charges.setToMaxForPool"
            : "NIMBLE.charges.setToEmptyForPool",
          { pool: pool.label }
        )
      );
      button.addEventListener("click", () => {
        this.#values.set(pool.id, isMax ? pool.max : 0);
        this.#refreshCard(pool.id);
      });
      return button;
    }

    #buildFooter() {
      const footer = document.createElement("footer");
      footer.classList.add("nimble-sheet__footer");
      const save = document.createElement("button");
      save.type = "button";
      save.classList.add("nimble-button");
      save.dataset.buttonVariant = "basic";
      save.textContent = game.i18n.localize("NIMBLE.charges.saveChanges");
      save.addEventListener("click", () => this.#submit());
      footer.append(save);
      return footer;
    }

    /* --- State ----------------------------------------------------------- */

    #valueOf(pool) {
      return this.#values.get(pool.id) ?? pool.current;
    }

    #step(pool, delta) {
      this.#values.set(
        pool.id,
        clampToMax(this.#valueOf(pool) + delta, pool.max)
      );
      this.#refreshCard(pool.id);
    }

    /**
     * Swap the value button for a focused number input, as the sheet does.
     */
    #startEditing(pool) {
      const card = this.#cards.get(pool.id);
      if (!card) return;

      const input = document.createElement("input");
      input.classList.add("charge-pool-card__input");
      input.type = "number";
      input.min = "0";
      input.max = String(pool.max);
      input.value = String(this.#valueOf(pool));

      const confirm = () => {
        const parsed = Number.parseInt(input.value, 10);
        if (Number.isFinite(parsed) && parsed >= 0) {
          this.#values.set(pool.id, Math.min(pool.max, parsed));
        }
        input.replaceWith(card.value);
        this.#refreshCard(pool.id);
      };

      input.addEventListener("blur", confirm);
      input.addEventListener("keydown", (event) => {
        if (event.key === "Enter") {
          event.preventDefault();
          confirm();
          return;
        }
        if (event.key === "Escape") {
          event.preventDefault();
          input.removeEventListener("blur", confirm);
          input.replaceWith(card.value);
          this.#refreshCard(pool.id);
        }
      });

      card.value.replaceWith(input);
      input.focus();
      input.select();
    }

    #refreshCard(poolId) {
      const card = this.#cards.get(poolId);
      if (!card) return;

      const value = this.#valueOf(card.pool);
      card.value.textContent = `${value}/${card.pool.max}`;
      card.current.style.color = poolColor(value, card.pool.max);
      card.minus.disabled = value <= 0;
      card.plus.disabled = value >= card.pool.max;
    }

    /* --- Save ------------------------------------------------------------ */

    async #submit() {
      const changes = [];

      for (const pool of this.pools) {
        const target = this.#valueOf(pool);
        if (target === pool.current) continue;
        const change = await adjustChargePool(
          this.#actor,
          pool.id,
          "set",
          target
        );
        if (change) changes.push(change);
      }

      if (changes.length > 0) {
        const itemName =
          this.#actor.items.get(this.#itemId)?.name ??
          changes[0].pool.sourceItemName ??
          game.i18n.localize("NIMBLE.charges.unknownItem");
        await createChargeAdjustmentCard(this.#actor, itemName, changes);
      }

      await this.close();
    }
  };

  return ChargesDialog;
}

/**
 * Open the charge configuration popup for one item of an actor.
 *
 * @param {Actor}  actor
 * @param {string} itemId          The pool's source item.
 * @param {string} [fallbackPoolId] Shown alone when that item no longer exists.
 */
export function openChargesDialog(actor, itemId, fallbackPoolId) {
  return getChargesDialogClass().open(actor, itemId, fallbackPoolId);
}
