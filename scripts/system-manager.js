// System Module Imports
import { ActionHandler } from "./action-handler.js";
import { RollHandler as Core } from "./roll-handler.js";
import { DEFAULTS } from "./defaults.js";
import * as systemSettings from "./settings.js";

export let SystemManager = null;

Hooks.once("tokenActionHudCoreApiReady", async (coreModule) => {
  /**
   * Extends Token Action HUD Core's SystemManager class
   */
  SystemManager = class SystemManager extends coreModule.api.SystemManager {
    /**
     * Returns an instance of the ActionHandler to Token Action HUD Core
     * @override
     * @returns {class} The ActionHandler instance
     */
    getActionHandler() {
      return new ActionHandler();
    }

    /**
     * Returns a list of roll handlers to Token Action HUD Core
     * @override
     * @returns {object} The available roll handlers
     */
    getAvailableRollHandlers() {
      const choices = { core: "Core Nimble" };
      return choices;
    }

    /**
     * Returns an instance of the RollHandler to Token Action HUD Core
     * @override
     * @param {string} rollHandlerId The roll handler ID
     * @returns {class} The RollHandler instance
     */
    getRollHandler(rollHandlerId) {
      let rollHandler;
      switch (rollHandlerId) {
        case "core":
        default:
          rollHandler = new Core();
          break;
      }
      return rollHandler;
    }

    /**
     * Returns the default layout and groups to Token Action HUD Core
     * @override
     * @returns {object} The default layout and groups
     */
    async registerDefaults() {
      return DEFAULTS;
    }

    /**
     * Register Token Action HUD system module settings
     * @override
     * @param {function} coreUpdate The Token Action HUD Core update function
     */
    registerSettings(coreUpdate) {
      systemSettings.register(coreUpdate);
    }

    /**
     * Returns styles to Token Action HUD Core
     * @override
     * @returns {object} The TAH system styles
     */
    registerStyles() {
      return {};
    }
  };
});
