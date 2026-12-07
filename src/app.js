// -----------------------------------------------------------------------------
// Handlers of the integration, registered on a GladysIntegration BEFORE
// connect(). Kept out of index.js so the tests can register them on the SDK's
// fake Gladys and drive the whole integration without any network.
// -----------------------------------------------------------------------------

import { createLogger } from '@gladysassistant/integration-sdk';
import { ACTIONS } from './actions.js';
import { normalizeConfig } from './config.js';
import { buildDiscoveredDevices } from './devices/index.js';
import { createRedditClient } from './reddit.js';
import { SCENE_ACTIONS } from './scenes.js';
import { createStateStore } from './state.js';
import { createWatcher } from './watcher.js';
import { refreshWidgets, WIDGETS } from './widgets.js';

const logger = createLogger({ name: 'app' });

/**
 * @param {import('@gladysassistant/integration-sdk').GladysIntegration} gladys
 * @param {{ client?: object, store?: object, stateFile?: string }} [options]
 */
export function registerHandlers(gladys, options = {}) {
  const client = options.client ?? createRedditClient();
  const store = options.store ?? createStateStore(options.stateFile);

  // Current configuration (hot-reloaded via onConfigUpdated).
  let config = normalizeConfig();
  const getConfig = () => config;

  const watcher = createWatcher({ gladys, client, store, onChange: () => refreshWidgets(gladys) });
  const context = () => ({ config, client, watcher });

  // --- Discovery: one device per configured subreddit ------------------------
  gladys.onScanRequest(async () => {
    await gladys.publishDiscoveredDevices(buildDiscoveredDevices(gladys, config));
  });

  // Gladys drops the states of a device until it exists: send the latest post
  // as soon as the user creates it, instead of waiting for the next check.
  gladys.onDeviceCreated(async () => {
    await watcher.publishLatestStates(config);
  });

  // --- Manifest actions (Configuration screen buttons) -----------------------
  for (const [key, handler] of Object.entries(ACTIONS)) {
    gladys.onAction(key, (fields) => handler(gladys, { fields, ...context() }));
  }

  // --- Scene actions ---------------------------------------------------------
  for (const [key, handler] of Object.entries(SCENE_ACTIONS)) {
    gladys.onSceneAction(key, (fields) => handler(gladys, { fields, ...context() }));
  }

  // --- Dashboard widgets -----------------------------------------------------
  for (const [key, widget] of Object.entries(WIDGETS)) {
    gladys.onWidgetGet(key, (request) => widget.get(gladys, { ...request, ...context() }));
    gladys.onWidgetAction(key, (actionKey, params, { settings }) =>
      widget.action(gladys, { actionKey, params, settings, ...context() }),
    );
  }

  // --- Configuration updated by the user -------------------------------------
  gladys.onConfigUpdated(async (newConfig) => {
    logger.info('Configuration updated');
    config = normalizeConfig(newConfig);
    // publishDiscoveredDevices is idempotent (upsert by external_id).
    await gladys.publishDiscoveredDevices(buildDiscoveredDevices(gladys, config));
    // New credentials or subreddits: check right away, then on the new pace.
    watcher.start(getConfig);
  });

  // --- Connection lifecycle --------------------------------------------------
  gladys.on('connected', async () => {
    try {
      config = normalizeConfig(await gladys.getConfig());
      await gladys.publishDiscoveredDevices(buildDiscoveredDevices(gladys, config));
      // The first check publishes the connection status (Configuration screen)
      // and nudges the widgets, whose nudges were dropped while disconnected.
      watcher.start(getConfig);
    } catch (err) {
      logger.error('Post-connection initialization failed', err);
      await gladys
        .setConnectionStatus(false, {
          en: 'Initialization failed, check the integration logs.',
          fr: "L'initialisation a échoué, consultez les logs de l'intégration.",
          de: 'Initialisierung fehlgeschlagen, prüfen Sie die Logs der Integration.',
          es: 'La inicialización falló, consulte los registros de la integración.',
        })
        .catch(() => {});
    }
  });

  // No point in reading Reddit while the events cannot reach Gladys.
  gladys.on('disconnected', () => watcher.stop());

  return { watcher, getConfig };
}
