// -----------------------------------------------------------------------------
// Reddit API client.
//
// Reddit only serves its API to OAuth clients: the user creates a "script" app
// on https://www.reddit.com/prefs/apps and types its id and secret in the
// configuration. Two grants are used:
//   - with a username and a password: the "password" grant, the requests run
//     as that account (what the Home Assistant integration does with PRAW);
//   - without: the "client_credentials" grant (application-only OAuth), enough
//     to read the public subreddits.
// The token lives one hour; it is cached in memory and renewed before expiry,
// or after a 401.
//
// Node provides `fetch` natively: no dependency. `fetch` is looked up at call
// time so the tests can mock it, and no call ever leaves the tests.
// -----------------------------------------------------------------------------

import { createLogger } from '@gladysassistant/integration-sdk';

const logger = createLogger({ name: 'reddit' });

const TOKEN_URL = 'https://www.reddit.com/api/v1/access_token';
const API_URL = 'https://oauth.reddit.com';
export const REDDIT_URL = 'https://www.reddit.com';

// Reddit asks every client for a unique, descriptive User-Agent and throttles
// the generic ones. It names the application only, never the user.
export const USER_AGENT = 'node:gladys-reddit:v1 (Gladys Assistant integration)';

// Listing orders, the `sort_by` options of the manifest.
export const SORTS = ['new', 'hot', 'top', 'rising', 'controversial'];

// Reddit's own rule for a community name: 3 to 21 letters, digits or
// underscores (a few historical ones have 2 characters).
const SUBREDDIT_NAME = /^[A-Za-z0-9][A-Za-z0-9_]{1,20}$/;

const REQUEST_TIMEOUT_MS = 15_000;
// Renew the token a minute before Reddit says it expires.
const TOKEN_MARGIN_MS = 60_000;

/** Error of a Reddit request, with a `code` the callers can branch on. */
export class RedditError extends Error {
  /**
   * @param {string} message
   * @param {{ code: 'auth' | 'not_found' | 'forbidden' | 'rate_limited' | 'http' | 'network', status?: number }} details
   */
  constructor(message, { code, status } = {}) {
    super(message);
    this.name = 'RedditError';
    this.code = code;
    this.status = status;
  }
}

/** True when `name` can be a subreddit name. */
export function isSubredditName(name) {
  return typeof name === 'string' && SUBREDDIT_NAME.test(name);
}

/**
 * Split the `subreddits` field typed by the user: commas, semicolons, spaces
 * or new lines separate the entries; a `r/` prefix or a full Reddit URL is
 * accepted. Duplicates are dropped case-insensitively (Reddit names are), the
 * first spelling is kept for the display.
 * @param {string} raw
 * @returns {{ valid: string[], invalid: string[] }}
 */
export function parseSubreddits(raw) {
  const valid = [];
  const invalid = [];
  const seen = new Set();
  for (const entry of String(raw ?? '').split(/[\s,;]+/)) {
    const name = entry
      .replace(/^https?:\/\/(www\.|old\.|new\.)?reddit\.com/i, '')
      .replace(/^\/?r\//i, '')
      .replace(/\/+$/, '');
    if (name === '') {
      continue;
    }
    if (!isSubredditName(name)) {
      invalid.push(entry);
      continue;
    }
    if (!seen.has(name.toLowerCase())) {
      seen.add(name.toLowerCase());
      valid.push(name);
    }
  }
  return { valid, invalid };
}

/**
 * Turn a listing child (`kind: "t3"`) into the post the integration handles.
 * `created` stays in seconds, Reddit's unit; `permalink` is absolute.
 */
export function toPost(data) {
  return {
    id: String(data.id),
    subreddit: String(data.subreddit ?? ''),
    title: String(data.title ?? ''),
    author: String(data.author ?? '[deleted]'),
    permalink: `${REDDIT_URL}${data.permalink ?? ''}`,
    url: typeof data.url === 'string' ? data.url : '',
    body: typeof data.selftext === 'string' ? data.selftext : '',
    score: Number.isFinite(data.score) ? data.score : 0,
    comments: Number.isFinite(data.num_comments) ? data.num_comments : 0,
    created: Number.isFinite(data.created_utc) ? data.created_utc : 0,
    flair: typeof data.link_flair_text === 'string' ? data.link_flair_text : '',
    nsfw: data.over_18 === true,
    stickied: data.stickied === true,
  };
}

// One string per set of credentials: a change of any of them drops the token.
const credentialsKey = (config) =>
  [config.client_id, config.client_secret, config.username, config.password].join('\n');

/**
 * Create a Reddit client. Stateless except for the cached access token.
 * @param {{ now?: () => number }} [options]
 */
export function createRedditClient({ now = Date.now } = {}) {
  let token = null;
  let tokenExpiresAt = 0;
  let tokenCredentials = null;

  async function send(url, init) {
    try {
      return await globalThis.fetch(url, {
        ...init,
        headers: { 'User-Agent': USER_AGENT, ...init.headers },
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });
    } catch (err) {
      throw new RedditError(`Reddit is unreachable: ${err.message}`, { code: 'network' });
    }
  }

  async function authenticate(config) {
    const key = credentialsKey(config);
    if (token && tokenCredentials === key && now() < tokenExpiresAt) {
      return token;
    }
    const body = new URLSearchParams(
      config.username && config.password
        ? { grant_type: 'password', username: config.username, password: config.password }
        : { grant_type: 'client_credentials' },
    );
    const basic = Buffer.from(`${config.client_id}:${config.client_secret}`).toString('base64');
    const response = await send(TOKEN_URL, {
      method: 'POST',
      headers: {
        Authorization: `Basic ${basic}`,
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body,
    });
    if (response.status === 401 || response.status === 403) {
      throw new RedditError('Reddit refused the app id or secret', {
        code: 'auth',
        status: response.status,
      });
    }
    if (response.status === 429) {
      throw new RedditError('Reddit rate limit reached', { code: 'rate_limited', status: 429 });
    }
    if (!response.ok) {
      throw new RedditError(`Reddit authentication failed (HTTP ${response.status})`, {
        code: 'http',
        status: response.status,
      });
    }
    const payload = await response.json();
    // A wrong username or password is a 200 carrying `error: invalid_grant`.
    if (payload.error || typeof payload.access_token !== 'string') {
      throw new RedditError(
        `Reddit refused the credentials (${payload.error ?? 'no access token'})`,
        { code: 'auth' },
      );
    }
    token = payload.access_token;
    tokenCredentials = key;
    tokenExpiresAt = now() + Number(payload.expires_in ?? 3600) * 1000 - TOKEN_MARGIN_MS;
    logger.debug('New Reddit access token obtained');
    return token;
  }

  async function get(config, path, { retried = false } = {}) {
    const accessToken = await authenticate(config);
    const response = await send(`${API_URL}${path}`, {
      headers: { Authorization: `bearer ${accessToken}` },
      // A missing subreddit answers with a redirect to the search page:
      // never follow it, it would read as an empty listing.
      redirect: 'manual',
    });
    if (response.status === 401 && !retried) {
      // Token revoked or expired early: renew it once.
      token = null;
      return get(config, path, { retried: true });
    }
    if (response.status === 401) {
      throw new RedditError('Reddit refused the access token', { code: 'auth', status: 401 });
    }
    if (response.status === 403) {
      throw new RedditError('This subreddit is private or quarantined', {
        code: 'forbidden',
        status: 403,
      });
    }
    if (response.status === 404 || (response.status >= 300 && response.status < 400)) {
      throw new RedditError('This subreddit does not exist or was banned', {
        code: 'not_found',
        status: response.status,
      });
    }
    if (response.status === 429) {
      throw new RedditError('Reddit rate limit reached', { code: 'rate_limited', status: 429 });
    }
    if (!response.ok) {
      throw new RedditError(`Reddit answered HTTP ${response.status}`, {
        code: 'http',
        status: response.status,
      });
    }
    return response.json();
  }

  return {
    /**
     * Read the posts of a subreddit, in the listing order.
     * @param {object} config normalized config (credentials, sort_by, maximum)
     * @param {string} subreddit name without the `r/` prefix
     * @param {{ sort?: string, limit?: number }} [options]
     */
    async getPosts(config, subreddit, { sort = config.sort_by, limit = config.maximum } = {}) {
      if (!isSubredditName(subreddit)) {
        throw new RedditError(`"${subreddit}" is not a subreddit name`, { code: 'not_found' });
      }
      const order = SORTS.includes(sort) ? sort : 'new';
      const query = new URLSearchParams({ limit: String(limit), raw_json: '1' });
      const listing = await get(config, `/r/${subreddit}/${order}?${query}`);
      const children = listing?.data?.children;
      if (!Array.isArray(children)) {
        throw new RedditError('Unexpected answer from Reddit', { code: 'http' });
      }
      return children.filter((child) => child?.kind === 't3').map((child) => toPost(child.data));
    },

    /** Forget the cached token (e.g. after a credentials change). */
    reset() {
      token = null;
      tokenCredentials = null;
      tokenExpiresAt = 0;
    },
  };
}
