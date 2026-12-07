import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { createFakeGladys } from '@gladysassistant/integration-sdk/testing';
import { normalizeConfig } from '../src/config.js';
import { FEATURE, subredditIds } from '../src/devices/subreddit.js';
import { createRedditClient } from '../src/reddit.js';
import { createStateStore } from '../src/state.js';
import {
  createWatcher,
  detectNewPosts,
  latestPost,
  NEW_POST_TRIGGER,
  nextSeen,
  STATUS_MESSAGES,
} from '../src/watcher.js';
import { CONFIGURED, memoryStore, mockReddit, redditPost, tempDir } from './helpers.js';

const config = normalizeConfig(CONFIGURED);
const T0 = 1_765_000_000;

function setup(t, listings) {
  const reddit = mockReddit(t, {
    listings: { homeautomation: [], selfhosted: [], ...listings },
  });
  const gladys = createFakeGladys();
  const store = memoryStore();
  const watcher = createWatcher({ gladys, client: createRedditClient(), store });
  return { reddit, gladys, store, watcher };
}

test('detectNewPosts: nothing is new on the first read', () => {
  assert.deepEqual(detectNewPosts(undefined, [{ id: 'a', created: T0 }]), []);
});

test('detectNewPosts: unknown and recent posts are new, oldest first', () => {
  const seen = { newest: T0, ids: ['a'] };
  const posts = [
    { id: 'c', created: T0 + 20 },
    { id: 'b', created: T0 + 10 },
    { id: 'a', created: T0 },
    // Old post climbing back into a "hot" listing: not new.
    { id: 'old', created: T0 - 3600 },
    // Same second as the newest known post, but another one: new.
    { id: 'twin', created: T0 },
  ];
  assert.deepEqual(
    detectNewPosts(seen, posts).map((post) => post.id),
    ['twin', 'b', 'c'],
  );
});

test('nextSeen keeps the newest date and the ids of the posts read', () => {
  const seen = nextSeen({ newest: T0, ids: ['a'] }, [
    { id: 'b', created: T0 + 5 },
    { id: 'old', created: T0 - 5 },
  ]);
  assert.deepEqual(seen, { newest: T0 + 5, ids: ['b', 'old', 'a'] });
  assert.deepEqual(nextSeen(undefined, []), { newest: 0, ids: [] });
});

test('latestPost skips the pinned posts leading a "hot" listing', () => {
  const posts = [
    { id: 'pinned', created: T0 + 100, stickied: true },
    { id: 'a', created: T0 },
    { id: 'b', created: T0 + 10 },
  ];
  assert.equal(latestPost(posts).id, 'b');
  assert.equal(latestPost([]), null);
});

test('the first check sets the baseline: states published, no scene event', async (t) => {
  const { gladys, watcher } = setup(t, {
    homeautomation: [redditPost('b', { created_utc: T0 + 10 }), redditPost('a')],
  });
  const result = await watcher.check(config);
  assert.deepEqual(result, { checked: 2, newPosts: 0, errors: [] });
  assert.equal(gladys.fake.sceneEvents.length, 0);
  const ids = subredditIds(gladys, 'homeautomation');
  assert.equal(gladys.fake.lastState(ids.feature(FEATURE.TITLE)), 'Post b');
  assert.equal(gladys.fake.lastState(ids.feature(FEATURE.AUTHOR)), 'alice');
  assert.deepEqual(gladys.fake.connectionStatus, { connected: true });
});

test('a new post fires one new_post event carrying the post', async (t) => {
  const { reddit, gladys, watcher } = setup(t, { homeautomation: [redditPost('a')] });
  await watcher.check(config);

  reddit.listings.homeautomation = [
    redditPost('b', {
      created_utc: T0 + 60,
      title: 'Zigbee or Matter?',
      author: 'bob',
      selftext: 'Which one?',
      link_flair_text: 'Question',
      score: 5,
      num_comments: 7,
    }),
    redditPost('a'),
  ];
  const result = await watcher.check(config);
  assert.equal(result.newPosts, 1);
  assert.equal(gladys.fake.sceneEvents.length, 1);
  const [event] = gladys.fake.sceneEvents;
  assert.equal(event.key, NEW_POST_TRIGGER);
  assert.deepEqual(event.data, {
    device: subredditIds(gladys, 'homeautomation').device,
    subreddit: 'homeautomation',
    title: 'Zigbee or Matter?',
    author: 'bob',
    url: 'https://www.reddit.com/r/homeautomation/comments/b/post_b/',
    link: 'https://www.reddit.com/r/homeautomation/comments/b/post_b/',
    body: 'Which one?',
    flair: 'Question',
    score: 5,
    comments: 7,
  });

  // Read again: already seen, no second event.
  await watcher.check(config);
  assert.equal(gladys.fake.sceneEvents.length, 1);
});

test('a long text is cut to the 1000 characters a scene event string holds', async (t) => {
  const { reddit, gladys, watcher } = setup(t, { homeautomation: [] });
  await watcher.check(config);
  reddit.listings.homeautomation = [redditPost('long', { selftext: 'x'.repeat(5000) })];
  await watcher.check(config);
  assert.equal(gladys.fake.sceneEvents[0].data.body.length, 1000);
});

test('several new posts fire in publication order', async (t) => {
  const { reddit, gladys, watcher } = setup(t, { selfhosted: [redditPost('a')] });
  await watcher.check(config);
  reddit.listings.selfhosted = [
    redditPost('c', { created_utc: T0 + 20 }),
    redditPost('b', { created_utc: T0 + 10 }),
    redditPost('a'),
  ];
  await watcher.check(config);
  assert.deepEqual(
    gladys.fake.sceneEvents.map((event) => event.data.title),
    ['Post b', 'Post c'],
  );
});

test('a refused scene event is logged, never replayed', async (t) => {
  const { reddit, gladys, watcher } = setup(t, { homeautomation: [] });
  await watcher.check(config);
  reddit.listings.homeautomation = [redditPost('a')];
  t.mock.method(gladys, 'publishSceneEvent', async () => {
    throw new Error('429');
  });
  const result = await watcher.check(config);
  assert.equal(result.newPosts, 1);
  gladys.publishSceneEvent.mock.restore();
  await watcher.check(config);
  assert.equal(gladys.fake.sceneEvents.length, 0);
});

test('one unreadable subreddit does not stop the others', async (t) => {
  const { reddit, gladys, watcher } = setup(t, { homeautomation: [redditPost('a')] });
  reddit.status.selfhosted = 403;
  const result = await watcher.check(config);
  assert.equal(result.checked, 1);
  assert.deepEqual(result.errors, [{ subreddit: 'selfhosted', code: 'forbidden' }]);
  assert.deepEqual(gladys.fake.connectionStatus, { connected: true });
  const snapshot = watcher.snapshot(config);
  assert.equal(snapshot[1].error, 'forbidden');
});

test('refused credentials stop the check and show in the Configuration screen', async (t) => {
  const { reddit, gladys, watcher } = setup(t);
  reddit.token = { error: 'invalid_grant' };
  const result = await watcher.check(config);
  assert.equal(result.checked, 0);
  assert.equal(reddit.tokenRequests().length, 1, 'not retried for every subreddit');
  assert.deepEqual(gladys.fake.connectionStatus, {
    connected: false,
    message: STATUS_MESSAGES.auth,
  });
});

test('Reddit unreachable for every subreddit sets the integration disconnected', async (t) => {
  const { reddit, gladys, watcher } = setup(t);
  reddit.down = true;
  await watcher.check(config);
  assert.deepEqual(gladys.fake.connectionStatus, {
    connected: false,
    message: STATUS_MESSAGES.unreachable,
  });
});

test('without credentials or subreddits nothing is requested', async (t) => {
  const { reddit, gladys, watcher } = setup(t);
  await watcher.check(normalizeConfig({ subreddits: 'homeautomation' }));
  assert.deepEqual(gladys.fake.connectionStatus, {
    connected: false,
    message: STATUS_MESSAGES.missingCredentials,
  });
  await watcher.check(normalizeConfig({ client_id: 'a', client_secret: 'b' }));
  assert.deepEqual(gladys.fake.connectionStatus, {
    connected: false,
    message: STATUS_MESSAGES.noSubreddit,
  });
  assert.equal(reddit.requests.length, 0);
});

test('the connection status is only sent when it changes', async (t) => {
  const { gladys, watcher } = setup(t);
  await watcher.check(config);
  await watcher.check(config);
  assert.equal(gladys.fake.connectionStatuses.length, 1);
});

test('two checks at once share the same requests', async (t) => {
  const { reddit, watcher } = setup(t);
  const [first, second] = await Promise.all([watcher.check(config), watcher.check(config)]);
  assert.equal(first, second);
  assert.equal(reddit.listingRequests().length, 2, 'one request per subreddit');
});

test('a subreddit removed from the configuration leaves the snapshot', async (t) => {
  const { watcher } = setup(t, { homeautomation: [redditPost('a')] });
  await watcher.check(config);
  const onlyOne = normalizeConfig({ ...CONFIGURED, subreddits: 'selfhosted' });
  await watcher.check(onlyOne);
  assert.deepEqual(
    watcher.snapshot(config).map((entry) => entry.subreddit),
    ['selfhosted'],
  );
});

test('what was seen survives a restart (state file under the data volume)', async (t) => {
  const dir = await tempDir(t);
  const file = join(dir, 'reddit-state.json');
  const reddit = mockReddit(t, { listings: { homeautomation: [redditPost('a')], selfhosted: [] } });

  const first = createFakeGladys();
  await createWatcher({
    gladys: first,
    client: createRedditClient(),
    store: createStateStore(file),
  }).check(config);
  const saved = JSON.parse(await readFile(file, 'utf8'));
  assert.deepEqual(saved.subreddits.homeautomation, { newest: T0, ids: ['a'] });

  // Published while the container was stopped: fired after the restart.
  reddit.listings.homeautomation = [redditPost('b', { created_utc: T0 + 30 }), redditPost('a')];
  const second = createFakeGladys();
  await createWatcher({
    gladys: second,
    client: createRedditClient(),
    store: createStateStore(file),
  }).check(config);
  assert.deepEqual(
    second.fake.sceneEvents.map((event) => event.data.title),
    ['Post b'],
  );
});

test('an unwritable state file does not stop the watcher', async (t) => {
  const dir = await tempDir(t);
  const { gladys } = setup(t, { homeautomation: [redditPost('a')] });
  // A directory in place of the file: neither readable nor writable as one.
  const watcher = createWatcher({
    gladys,
    client: createRedditClient(),
    store: createStateStore(dir),
  });
  const result = await watcher.check(config);
  assert.equal(result.checked, 2);
});

test('the watcher checks at start, then every poll_frequency seconds, until stopped', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { reddit, watcher } = setup(t);
  const flush = async () => {
    for (let i = 0; i < 20; i += 1) {
      await new Promise((resolve) => setImmediate(resolve));
    }
  };
  watcher.start(() => config);
  t.mock.timers.tick(0);
  await flush();
  assert.equal(reddit.listingRequests().length, 2, 'checked at start');

  t.mock.timers.tick(299_000);
  await flush();
  assert.equal(reddit.listingRequests().length, 2, 'not before poll_frequency');
  t.mock.timers.tick(1_000);
  await flush();
  assert.equal(reddit.listingRequests().length, 4, 'checked again after 300 s');

  watcher.stop();
  t.mock.timers.tick(600_000);
  await flush();
  assert.equal(reddit.listingRequests().length, 4, 'stopped');
});

test('publishLatestStates re-sends the latest post of every subreddit', async (t) => {
  const { gladys, watcher } = setup(t, { homeautomation: [redditPost('a')] });
  await watcher.check(config);
  const ids = subredditIds(gladys, 'homeautomation');
  gladys.forgetPublishedStates(ids.device);
  const before = gladys.fake.states.length;
  await watcher.publishLatestStates(config);
  assert.equal(gladys.fake.states.length, before + 3);
});
