// -----------------------------------------------------------------------------
// Test helpers: a fake Reddit behind a mocked `fetch`. Tests never touch the
// network: every request the code sends lands here and is recorded.
// -----------------------------------------------------------------------------

import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const json = (status, body) => ({
  ok: status >= 200 && status < 300,
  status,
  json: async () => body,
});

/** A Reddit listing child, with the fields the API sends. */
export function redditPost(id, overrides = {}) {
  return {
    kind: 't3',
    data: {
      id,
      name: `t3_${id}`,
      subreddit: 'homeautomation',
      title: `Post ${id}`,
      author: 'alice',
      permalink: `/r/homeautomation/comments/${id}/post_${id}/`,
      url: `https://www.reddit.com/r/homeautomation/comments/${id}/post_${id}/`,
      selftext: '',
      score: 12,
      num_comments: 3,
      created_utc: 1_765_000_000,
      link_flair_text: null,
      over_18: false,
      stickied: false,
      ...overrides,
    },
  };
}

/**
 * Mock `globalThis.fetch` with a fake Reddit.
 * @param {import('node:test').TestContext} t
 * @param {{ listings?: Record<string, object[]>, status?: Record<string, number>, token?: object, tokenStatus?: number }} [options]
 *   `listings` maps a lower-case subreddit to its children; `status` forces an
 *   HTTP status for a subreddit; `token` replaces the token answer.
 */
export function mockReddit(t, options = {}) {
  const reddit = {
    listings: options.listings ?? {},
    status: options.status ?? {},
    token: options.token ?? { access_token: 'token-1', token_type: 'bearer', expires_in: 3600 },
    tokenStatus: options.tokenStatus ?? 200,
    requests: [],
    down: false,
  };
  t.mock.method(globalThis, 'fetch', async (url, init = {}) => {
    const target = new URL(url);
    reddit.requests.push({ url: target, init });
    if (reddit.down) {
      throw new TypeError('fetch failed');
    }
    if (target.pathname === '/api/v1/access_token') {
      return json(reddit.tokenStatus, reddit.token);
    }
    const match = target.pathname.match(/^\/r\/([^/]+)\/([a-z]+)$/);
    if (!match) {
      return json(404, { error: 404 });
    }
    const subreddit = match[1].toLowerCase();
    if (reddit.status[subreddit]) {
      return json(reddit.status[subreddit], {});
    }
    const children = reddit.listings[subreddit];
    if (!children) {
      return json(302, {});
    }
    const limit = Number(target.searchParams.get('limit') ?? 25);
    return json(200, { kind: 'Listing', data: { children: children.slice(0, limit) } });
  });
  reddit.listingRequests = () =>
    reddit.requests.filter((request) => request.url.hostname === 'oauth.reddit.com');
  reddit.tokenRequests = () =>
    reddit.requests.filter((request) => request.url.pathname === '/api/v1/access_token');
  return reddit;
}

/** A fresh temporary directory, removed after the test. */
export async function tempDir(t) {
  const dir = await mkdtemp(join(tmpdir(), 'gladys-reddit-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  return dir;
}

/** An in-memory state store, same shape as src/state.js. */
export function memoryStore() {
  const entries = {};
  return {
    entries,
    async load() {},
    get: (subreddit) => entries[subreddit.toLowerCase()],
    set: (subreddit, value) => {
      entries[subreddit.toLowerCase()] = value;
    },
    async save() {},
  };
}

export const CONFIGURED = {
  client_id: 'app-id',
  client_secret: 'app-secret',
  subreddits: 'homeautomation, r/selfhosted',
};
