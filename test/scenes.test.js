import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createFakeGladys } from '@gladysassistant/integration-sdk/testing';
import { normalizeConfig } from '../src/config.js';
import { subredditIds } from '../src/devices/subreddit.js';
import { createRedditClient } from '../src/reddit.js';
import { GET_LATEST_POST_ACTION, SCENE_ACTIONS } from '../src/scenes.js';
import { CONFIGURED, mockReddit, redditPost } from './helpers.js';

const manifest = JSON.parse(
  await readFile(new URL('../gladys-assistant-integration.json', import.meta.url), 'utf8'),
);
const config = normalizeConfig(CONFIGURED);
const declarationOf = (list, key) => manifest[list].find((entry) => entry.key === key);
const keysOf = (list) => (list ?? []).map((entry) => entry.key);

const run = (gladys, fields) =>
  SCENE_ACTIONS[GET_LATEST_POST_ACTION](gladys, { fields, config, client: createRedditClient() });

test('get_latest_post resolves every declared output', async (t) => {
  const reddit = mockReddit(t, {
    listings: {
      homeautomation: [
        redditPost('z', {
          title: 'Home Assistant vs Gladys',
          author: 'carol',
          url: 'https://example.com/article',
          score: 42,
          num_comments: 9,
        }),
      ],
    },
  });
  const gladys = createFakeGladys();
  const outputs = await run(gladys, { device: subredditIds(gladys, 'homeautomation').device });
  assert.deepEqual(outputs, {
    found: true,
    title: 'Home Assistant vs Gladys',
    author: 'carol',
    url: 'https://www.reddit.com/r/homeautomation/comments/z/post_z/',
    link: 'https://example.com/article',
    score: 42,
    comments: 9,
    created_at: '2025-12-06T05:46:40.000Z',
  });
  assert.deepEqual(
    Object.keys(outputs).sort(),
    keysOf(declarationOf('scene_actions', GET_LATEST_POST_ACTION).outputs).sort(),
    'resolve exactly the declared outputs',
  );
  // The newest post, whatever the order chosen for the watcher.
  const [request] = reddit.listingRequests();
  assert.equal(request.url.pathname, '/r/homeautomation/new');
  assert.equal(request.url.searchParams.get('limit'), '1');
});

test('get_latest_post on an empty subreddit says so through `found`', async (t) => {
  mockReddit(t, { listings: { homeautomation: [] } });
  const gladys = createFakeGladys();
  const outputs = await run(gladys, { device: subredditIds(gladys, 'homeautomation').device });
  assert.equal(outputs.found, false);
  assert.equal(outputs.title, '');
});

test('get_latest_post never fires a scene event (no loop through the integration)', async (t) => {
  mockReddit(t, { listings: { homeautomation: [redditPost('a')] } });
  const gladys = createFakeGladys();
  await run(gladys, { device: subredditIds(gladys, 'homeautomation').device });
  assert.equal(gladys.fake.sceneEvents.length, 0);
});

test('get_latest_post refuses a device that is not a subreddit', async (t) => {
  const reddit = mockReddit(t);
  const gladys = createFakeGladys();
  await assert.rejects(run(gladys, { device: 'ext:other:plug:1' }), /subreddit device/);
  assert.equal(reddit.requests.length, 0);
});

test('the new_post trigger filters on the subreddit device and exposes the post', () => {
  const trigger = declarationOf('scene_triggers', 'new_post');
  assert.deepEqual(keysOf(trigger.fields), ['device']);
  assert.equal(trigger.fields[0].source, 'devices');
  assert.deepEqual(keysOf(trigger.variables), [
    'subreddit',
    'title',
    'author',
    'url',
    'link',
    'body',
    'flair',
    'score',
    'comments',
  ]);
});
