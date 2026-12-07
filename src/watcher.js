// -----------------------------------------------------------------------------
// The subreddit watcher: the heart of the integration.
//
// Every `poll_frequency` seconds it reads the configured subreddits, then for
// each one:
//   - publishes the latest post on the subreddit device (text features);
//   - fires the `new_post` scene trigger once per post it never saw before;
//   - keeps the posts in memory for the dashboard widget and the scene action.
//
// It runs on its own timer rather than on Gladys' device polling: the scene
// events then fire even for a subreddit whose device the user did not create,
// and one cycle reads all the subreddits with a single access token. A
// subreddit seen for the first time only sets the baseline: its current posts
// are not "new".
// -----------------------------------------------------------------------------

import { createLogger } from '@gladysassistant/integration-sdk';
import { hasCredentials } from './config.js';
import { latestPostStates, subredditIds } from './devices/subreddit.js';
import { RedditError } from './reddit.js';

const logger = createLogger({ name: 'watcher' });

// Scene trigger key, as declared in the manifest `scene_triggers` field. Keys
// are forever: scenes store it, so a published key is never renamed.
export const NEW_POST_TRIGGER = 'new_post';

// Every scene trigger key the integration fires (checked against the manifest
// by the tests: an undeclared key is a 404 on publishSceneEvent).
export const SCENE_TRIGGER_KEYS = [NEW_POST_TRIGGER];

// A scene event string holds at most 1000 characters.
const MAX_EVENT_STRING = 1000;

// Heartbeat of the latest-post states: an unchanged post is re-sent once a day
// so its value stays recently dated in Gladys.
const STATE_HEARTBEAT_MS = 24 * 60 * 60 * 1000;

// Status messages shown in the Configuration screen.
export const STATUS_MESSAGES = {
  missingCredentials: {
    en: 'Fill in the client id and secret of your Reddit app.',
    fr: "Renseignez l'identifiant et le secret de votre application Reddit.",
    de: 'Geben Sie die Client-ID und das Secret Ihrer Reddit-App ein.',
    es: 'Indique el ID de cliente y el secreto de su aplicación de Reddit.',
  },
  noSubreddit: {
    en: 'Add at least one subreddit to watch.',
    fr: 'Ajoutez au moins un subreddit à surveiller.',
    de: 'Fügen Sie mindestens einen Subreddit hinzu.',
    es: 'Añada al menos un subreddit que vigilar.',
  },
  auth: {
    en: 'Reddit refused the credentials: check the app id, secret, username and password.',
    fr: "Reddit a refusé les identifiants : vérifiez l'identifiant, le secret, le nom d'utilisateur et le mot de passe.",
    de: 'Reddit hat die Zugangsdaten abgelehnt: Client-ID, Secret, Benutzername und Passwort prüfen.',
    es: 'Reddit rechazó las credenciales: compruebe el ID, el secreto, el usuario y la contraseña.',
  },
  unreachable: {
    en: 'No subreddit could be read: Reddit is unreachable or refuses the requests.',
    fr: "Aucun subreddit n'a pu être lu : Reddit est injoignable ou refuse les requêtes.",
    de: 'Kein Subreddit lesbar: Reddit ist nicht erreichbar oder lehnt die Anfragen ab.',
    es: 'No se pudo leer ningún subreddit: Reddit no responde o rechaza las peticiones.',
  },
};

const clip = (value, max = MAX_EVENT_STRING) =>
  value.length > max ? `${value.slice(0, max - 1)}…` : value;

/**
 * The posts of a listing the watcher has never seen, oldest first. A post is
 * new when its id is unknown and it is not older than the newest post already
 * seen: an old post climbing back into a "hot" listing is not new.
 * @param {{ newest: number, ids: string[] } | undefined} seen
 * @param {Array<{ id: string, created: number }>} posts
 */
export function detectNewPosts(seen, posts) {
  if (!seen) {
    // First read of this subreddit: baseline only.
    return [];
  }
  const known = new Set(seen.ids);
  return posts
    .filter((post) => !known.has(post.id) && post.created >= seen.newest)
    .sort((a, b) => a.created - b.created);
}

/** What to remember after reading `posts`. */
export function nextSeen(seen, posts) {
  const newest = Math.max(seen?.newest ?? 0, ...posts.map((post) => post.created));
  const ids = [...new Set([...posts.map((post) => post.id), ...(seen?.ids ?? [])])];
  return { newest, ids };
}

/** The most recent post of a listing, pinned posts aside (they lead "hot"). */
export function latestPost(posts) {
  const candidates = posts.filter((post) => !post.stickied);
  const pool = candidates.length > 0 ? candidates : posts;
  return pool.reduce(
    (latest, post) => (!latest || post.created > latest.created ? post : latest),
    null,
  );
}

/** The flat `data` of a `new_post` scene event (≤ 30 primitive keys). */
export function newPostEventData(gladys, subreddit, post) {
  return {
    // The filter of the trigger: the value a `"source": "devices"` field stores.
    device: subredditIds(gladys, subreddit).device,
    subreddit: post.subreddit || subreddit,
    title: clip(post.title),
    author: clip(post.author),
    url: clip(post.permalink),
    link: clip(post.url),
    body: clip(post.body),
    flair: clip(post.flair),
    score: post.score,
    comments: post.comments,
  };
}

/**
 * @param {{
 *   gladys: import('@gladysassistant/integration-sdk').GladysIntegration,
 *   client: ReturnType<import('./reddit.js').createRedditClient>,
 *   store: ReturnType<import('./state.js').createStateStore>,
 *   onChange?: () => void,
 *   now?: () => number,
 * }} options
 */
export function createWatcher({ gladys, client, store, onChange = () => {}, now = Date.now }) {
  // Lower-case subreddit -> { subreddit, posts, checkedAt, error }.
  const latest = new Map();
  let loaded = false;
  let running = null;
  let timer = null;
  // Bumped by every start/stop: a cycle of a stopped loop never re-arms.
  let generation = 0;
  let lastStatus = null;

  async function setStatus(connected, message) {
    const key = JSON.stringify([connected, message ?? null]);
    if (key === lastStatus) {
      return;
    }
    try {
      await gladys.setConnectionStatus(connected, message);
      lastStatus = key;
    } catch (err) {
      logger.warn(`Connection status not published: ${err.message}`);
    }
  }

  async function readSubreddit(config, subreddit) {
    const posts = await client.getPosts(config, subreddit);
    const seen = store.get(subreddit);
    const fresh = detectNewPosts(seen, posts);
    // Remembered before publishing: a refused event is never replayed in a loop.
    store.set(subreddit, nextSeen(seen, posts));
    latest.set(subreddit.toLowerCase(), {
      subreddit,
      posts,
      checkedAt: new Date(now()).toISOString(),
      error: null,
    });

    const newest = latestPost(posts);
    if (newest) {
      // Only the changed values are sent; Gladys drops the states of a device
      // the user did not create.
      await gladys.publishChangedStates(latestPostStates(gladys, subreddit, newest), {
        heartbeat: STATE_HEARTBEAT_MS,
      });
    }
    for (const post of fresh) {
      logger.info(`New post in r/${subreddit}: ${post.id}`);
      try {
        await gladys.publishSceneEvent(NEW_POST_TRIGGER, newPostEventData(gladys, subreddit, post));
      } catch (err) {
        logger.error(`Scene event not published for ${post.id}: ${err.message}`);
      }
    }
    return fresh.length;
  }

  async function runCheck(config) {
    if (!loaded) {
      await store.load();
      loaded = true;
    }
    const result = { checked: 0, newPosts: 0, errors: [] };
    if (!hasCredentials(config)) {
      await setStatus(false, STATUS_MESSAGES.missingCredentials);
      return result;
    }
    if (config.subredditList.length === 0) {
      await setStatus(false, STATUS_MESSAGES.noSubreddit);
      return result;
    }

    // Forget the subreddits removed from the configuration.
    const configured = new Set(config.subredditList.map((name) => name.toLowerCase()));
    for (const key of latest.keys()) {
      if (!configured.has(key)) {
        latest.delete(key);
      }
    }

    let authFailed = false;
    for (const subreddit of config.subredditList) {
      try {
        result.newPosts += await readSubreddit(config, subreddit);
        result.checked += 1;
      } catch (err) {
        const code = err instanceof RedditError ? err.code : 'internal';
        logger.warn(`r/${subreddit} not read: ${err.message}`);
        result.errors.push({ subreddit, code });
        const previous = latest.get(subreddit.toLowerCase());
        latest.set(subreddit.toLowerCase(), {
          subreddit,
          posts: previous?.posts ?? [],
          checkedAt: previous?.checkedAt ?? null,
          error: code,
        });
        if (code === 'auth') {
          // Every other request would be refused the same way.
          authFailed = true;
          break;
        }
      }
    }
    await store.save();

    if (authFailed) {
      await setStatus(false, STATUS_MESSAGES.auth);
    } else if (result.checked === 0) {
      await setStatus(false, STATUS_MESSAGES.unreachable);
    } else {
      await setStatus(true);
    }
    onChange();
    return result;
  }

  const watcher = {
    /**
     * Read every configured subreddit now. A check already running is
     * joined, never doubled.
     * @returns {Promise<{ checked: number, newPosts: number, errors: Array<{ subreddit: string, code: string }> }>}
     */
    check(config) {
      if (!running) {
        running = runCheck(config).finally(() => {
          running = null;
        });
      }
      return running;
    },

    /**
     * Check now, then every `poll_frequency` seconds of the CURRENT config
     * (read through `getConfig` at every cycle). Restarting is stopping first.
     */
    start(getConfig) {
      watcher.stop();
      const current = generation;
      const cycle = async () => {
        try {
          await watcher.check(getConfig());
        } catch (err) {
          logger.error('Subreddit check failed', err);
        }
        if (current === generation) {
          timer = setTimeout(cycle, getConfig().poll_frequency * 1000);
        }
      };
      timer = setTimeout(cycle, 0);
    },

    stop() {
      generation += 1;
      clearTimeout(timer);
      timer = null;
    },

    /**
     * What the last checks read, for the widget: one entry per subreddit, in
     * the order of the configuration.
     */
    snapshot(config) {
      return config.subredditList
        .map((subreddit) => latest.get(subreddit.toLowerCase()))
        .filter(Boolean);
    },

    /**
     * Re-send the latest post of every subreddit, e.g. once the user created
     * a device (Gladys dropped its states until then).
     */
    async publishLatestStates(config) {
      const states = watcher
        .snapshot(config)
        .map((entry) => ({ entry, post: latestPost(entry.posts) }))
        .filter(({ post }) => post)
        .flatMap(({ entry, post }) => latestPostStates(gladys, entry.subreddit, post));
      if (states.length > 0) {
        await gladys.publishChangedStates(states, { heartbeat: STATE_HEARTBEAT_MS });
      }
    },
  };
  return watcher;
}
