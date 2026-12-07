// -----------------------------------------------------------------------------
// Integration configuration.
//
// The configuration is filled in by the user in Gladys, from the `config_schema`
// declared in `gladys-assistant-integration.json`. The SDK fetches it for you
// (`gladys.getConfig()`) and notifies you of every change through
// `gladys.onConfigUpdated()`.
//
// This module only provides defaults and normalizes the received object, so the
// rest of the code never has to deal with `undefined`, strings typed with
// spaces or a refresh interval out of range.
// -----------------------------------------------------------------------------

import { parseSubreddits, SORTS } from './reddit.js';

// Defaults: they MUST stay consistent with the `default` values declared in the
// `config_schema` of the manifest (test/manifest.test.js checks it).
export const DEFAULT_CONFIG = {
  // Credentials of the "script" app the user creates on reddit.com/prefs/apps.
  client_id: '',
  client_secret: '',
  // Optional: with them, the requests run as the user's own account (password
  // grant, like the Home Assistant integration); without them, as the app
  // alone (client credentials grant), which is enough to read public
  // subreddits.
  username: '',
  password: '',
  // Comma-separated list, e.g. "homeautomation, selfhosted".
  subreddits: '',
  // Order of the listing read for each subreddit (see SORTS).
  sort_by: 'new',
  // Posts read per subreddit and per check (Reddit caps a listing at 100).
  maximum: 10,
  // Seconds between two checks of the subreddits.
  poll_frequency: 300,
};

export const MAXIMUM_RANGE = { min: 1, max: 100 };
export const POLL_FREQUENCY_RANGE = { min: 60, max: 3600 };

const clamp = (value, { min, max }, fallback) => {
  const number = Math.round(Number(value));
  if (!Number.isFinite(number)) {
    return fallback;
  }
  return Math.min(max, Math.max(min, number));
};

const text = (value) => (typeof value === 'string' ? value.trim() : '');

/**
 * Merge the user config with the defaults.
 *
 * Adds two derived keys: `subredditList`, the valid subreddit names typed by
 * the user (deduplicated, without the `r/` prefix), and `invalidSubreddits`,
 * the entries that cannot be a subreddit name (reported by the connection
 * test instead of being requested).
 * @param {Record<string, unknown>} raw config returned by the SDK
 */
export function normalizeConfig(raw = {}) {
  const config = {
    ...DEFAULT_CONFIG,
    ...raw,
    client_id: text(raw.client_id),
    // Secrets are kept as typed: a space may be part of a password.
    client_secret: typeof raw.client_secret === 'string' ? raw.client_secret : '',
    username: text(raw.username).replace(/^\/?u\//i, ''),
    password: typeof raw.password === 'string' ? raw.password : '',
    subreddits: text(raw.subreddits),
    sort_by: SORTS.includes(raw.sort_by) ? raw.sort_by : DEFAULT_CONFIG.sort_by,
    maximum: clamp(raw.maximum ?? DEFAULT_CONFIG.maximum, MAXIMUM_RANGE, DEFAULT_CONFIG.maximum),
    poll_frequency: clamp(
      raw.poll_frequency ?? DEFAULT_CONFIG.poll_frequency,
      POLL_FREQUENCY_RANGE,
      DEFAULT_CONFIG.poll_frequency,
    ),
  };
  const { valid, invalid } = parseSubreddits(config.subreddits);
  return { ...config, subredditList: valid, invalidSubreddits: invalid };
}

/** True when the app credentials are filled in (the account is optional). */
export function hasCredentials(config) {
  return config.client_id !== '' && config.client_secret !== '';
}
