// -----------------------------------------------------------------------------
// Device registry.
//
// The integration has a single device type, the subreddit (./subreddit.js),
// with one device per subreddit typed in the configuration.
// -----------------------------------------------------------------------------

import { buildSubredditDevice, subredditFromExternalId } from './subreddit.js';

/**
 * Build the discovery payload for Gladys: one device per configured subreddit.
 */
export function buildDiscoveredDevices(gladys, config) {
  return config.subredditList.map((subreddit) => buildSubredditDevice(gladys, subreddit));
}

/**
 * Resolve the subreddit a device external_id stands for, with the spelling of
 * the configuration when it is still configured (for the display), the lower
 * case name of the id otherwise. Null for a foreign or malformed id.
 */
export function resolveSubreddit(gladys, config, externalId) {
  const name = subredditFromExternalId(gladys, externalId);
  if (!name) {
    return null;
  }
  return config.subredditList.find((subreddit) => subreddit.toLowerCase() === name) ?? name;
}
