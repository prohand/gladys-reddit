// -----------------------------------------------------------------------------
// Device type: SUBREDDIT
// One device per subreddit watched, like the one sensor per subreddit of the
// Home Assistant integration. Its text features carry the latest post; the
// "new post" itself is an EVENT (the `new_post` scene trigger), fired by the
// watcher (src/watcher.js), never a state.
// -----------------------------------------------------------------------------

import { DEVICE_FEATURE_CATEGORIES, DEVICE_FEATURE_TYPES } from '@gladysassistant/integration-sdk';
import { isSubredditName } from '../reddit.js';

export const DEVICE_TYPE = 'subreddit';

// Feature keys, kept in one place so discovery and publication always agree.
// Keys are forever: Gladys stores them.
export const FEATURE = {
  TITLE: 'latest-title',
  AUTHOR: 'latest-author',
  URL: 'latest-url',
};

const FEATURE_NAMES = {
  [FEATURE.TITLE]: 'Latest post',
  [FEATURE.AUTHOR]: 'Latest post author',
  [FEATURE.URL]: 'Latest post link',
};

// Gladys stores a text state in a bounded column: keep well under it.
const MAX_TEXT_STATE = 255;

/**
 * External ids of a subreddit device. The platform id is the subreddit name in
 * lower case: Reddit names are unique case-insensitively and cannot be
 * renamed, so the id never changes whatever spelling the user types.
 */
export function subredditIds(gladys, subreddit) {
  return gladys.externalIds(DEVICE_TYPE, subreddit.toLowerCase());
}

/**
 * The subreddit (lower case) behind a device external_id, or null when the id
 * is not a subreddit device of this integration — e.g. the value of a
 * `"source": "devices"` field.
 */
export function subredditFromExternalId(gladys, externalId) {
  if (typeof externalId !== 'string') {
    return null;
  }
  const prefix = gladys.externalIds(DEVICE_TYPE, '').device;
  if (!externalId.startsWith(prefix)) {
    return null;
  }
  const name = externalId.slice(prefix.length);
  return isSubredditName(name) ? name : null;
}

export function buildSubredditDevice(gladys, subreddit) {
  const ids = subredditIds(gladys, subreddit);
  return {
    name: `r/${subreddit}`,
    external_id: ids.device,
    // No poll_frequency: the watcher checks every subreddit on its own timer,
    // so the scene events fire even before the devices are created.
    features: Object.values(FEATURE).map((key) => ({
      name: FEATURE_NAMES[key],
      external_id: ids.feature(key),
      category: DEVICE_FEATURE_CATEGORIES.TEXT,
      type: DEVICE_FEATURE_TYPES.TEXT.TEXT,
      // A text has no range: 0/0, still mandatory (NOT NULL in Gladys).
      min: 0,
      max: 0,
      read_only: true,
      has_feedback: false,
      keep_history: false,
    })),
  };
}

const truncate = (value) =>
  value.length > MAX_TEXT_STATE ? `${value.slice(0, MAX_TEXT_STATE - 1)}…` : value;

/** The states describing the latest post of a subreddit (publishStates format). */
export function latestPostStates(gladys, subreddit, post) {
  const ids = subredditIds(gladys, subreddit);
  return [
    { device_feature_external_id: ids.feature(FEATURE.TITLE), text: truncate(post.title) },
    { device_feature_external_id: ids.feature(FEATURE.AUTHOR), text: truncate(post.author) },
    { device_feature_external_id: ids.feature(FEATURE.URL), text: truncate(post.permalink) },
  ];
}
