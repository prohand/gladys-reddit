import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validateWidgetContent } from '@gladysassistant/integration-sdk';
import { createFakeGladys } from '@gladysassistant/integration-sdk/testing';
import { normalizeConfig } from '../src/config.js';
import { subredditIds } from '../src/devices/subreddit.js';
import { createRedditClient, toPost } from '../src/reddit.js';
import { createWatcher } from '../src/watcher.js';
import {
  buildLatestPostsContent,
  LATEST_POSTS_ACTIONS,
  LATEST_POSTS_WIDGET,
  postItem,
  refreshWidgets,
  WIDGETS,
} from '../src/widgets.js';
import { CONFIGURED, memoryStore, mockReddit, redditPost } from './helpers.js';

const config = normalizeConfig(CONFIGURED);
const widget = WIDGETS[LATEST_POSTS_WIDGET];
const T0 = 1_765_000_000;

async function setup(t, listings) {
  const reddit = mockReddit(t, { listings: { homeautomation: [], selfhosted: [], ...listings } });
  const gladys = createFakeGladys();
  const watcher = createWatcher({ gladys, client: createRedditClient(), store: memoryStore() });
  await watcher.check(config);
  const get = (settings = {}) =>
    widget.get(gladys, { settings, language: 'en', units: 'metric', config, watcher });
  return { reddit, gladys, watcher, get };
}

const componentOf = (content, type) => content.components.find((c) => c.type === type);

test('the latest posts of every subreddit, newest first, rendered exactly as sent', async (t) => {
  const { get } = await setup(t, {
    homeautomation: [redditPost('a', { created_utc: T0 })],
    selfhosted: [
      redditPost('b', { created_utc: T0 + 10, subreddit: 'selfhosted', selftext: 'Body' }),
    ],
  });
  const content = await get();
  assert.deepEqual(validateWidgetContent(content), []);
  const list = componentOf(content, 'card-list');
  assert.deepEqual(
    list.items.map((item) => item.title),
    ['Post b', 'Post a'],
  );
  assert.equal(list.items[0].subtitle, 'r/selfhosted · u/alice');
  assert.equal(list.items[0].description, 'Body');
  assert.equal(list.items[0].date, '2025-12-06T05:46:50.000Z');
  assert.equal(componentOf(content, 'text').text, 'Reddit');
  assert.equal(componentOf(content, 'button').action.key, LATEST_POSTS_ACTIONS.REFRESH);
});

test('the widget settings narrow the list to one subreddit', async (t) => {
  const { gladys, get } = await setup(t, {
    homeautomation: [redditPost('a')],
    selfhosted: [redditPost('b', { subreddit: 'selfhosted' })],
  });
  const content = await get({ subreddit: subredditIds(gladys, 'selfhosted').device });
  assert.deepEqual(validateWidgetContent(content), []);
  assert.equal(componentOf(content, 'text').text, 'r/selfhosted');
  assert.deepEqual(
    componentOf(content, 'card-list').items.map((item) => item.title),
    ['Post b'],
  );
});

test('no post yet: a valid empty state, never an empty card list', async (t) => {
  const { get } = await setup(t);
  const content = await get();
  assert.deepEqual(validateWidgetContent(content), []);
  assert.equal(componentOf(content, 'card-list'), undefined);
  assert.ok(content.components.some((c) => c.type === 'text' && c.variant === 'body'));
});

test('a subreddit that cannot be read shows in the status list', async (t) => {
  const { reddit, watcher, get } = await setup(t);
  reddit.status.selfhosted = 404;
  await watcher.check(config);
  const content = await get();
  assert.deepEqual(validateWidgetContent(content), []);
  const [item] = componentOf(content, 'status').items;
  assert.equal(item.label, 'r/selfhosted');
  assert.equal(item.value.en, 'Not found');
});

test('long texts and many posts stay within the content budget', () => {
  const posts = Array.from({ length: 30 }, (_, i) =>
    toPost(
      redditPost(`p${i}`, {
        title: 'T'.repeat(300),
        author: 'a'.repeat(20),
        subreddit: 'a_very_long_subreddit',
        selftext: 'x'.repeat(40_000),
        score: 123_456,
        created_utc: T0 + i,
      }).data,
    ),
  );
  const content = buildLatestPostsContent([{ subreddit: 'x', posts, error: 'network' }], {
    title: 'r/a_very_long_subreddit_name_beyond_forty',
    ttlSeconds: 300,
  });
  assert.deepEqual(validateWidgetContent(content), []);
  assert.equal(componentOf(content, 'card-list').items.length, 8);
});

test('a link post also links to its target', () => {
  const item = postItem(toPost(redditPost('a', { url: 'https://example.com/x' }).data));
  assert.deepEqual(
    item.links.map((link) => link.url),
    ['https://www.reddit.com/r/homeautomation/comments/a/post_a/', 'https://example.com/x'],
  );
  const insecure = postItem(toPost(redditPost('b', { url: 'http://example.com/x' }).data));
  assert.equal(insecure.links.length, 1, 'only https links are allowed');
});

test('the refresh button checks the subreddits and answers with a toast', async (t) => {
  const { reddit, gladys, watcher } = await setup(t, { homeautomation: [redditPost('a')] });
  reddit.listings.homeautomation = [redditPost('b', { created_utc: T0 + 60 }), redditPost('a')];
  const toast = await widget.action(gladys, {
    actionKey: LATEST_POSTS_ACTIONS.REFRESH,
    params: {},
    settings: {},
    config,
    watcher,
  });
  assert.equal(toast.en, '2 subreddit(s) checked, 1 new post(s).');
  for (const lang of ['fr', 'de', 'es']) {
    assert.ok(toast[lang].length > 0 && toast[lang].length <= 200);
  }
  assert.equal(gladys.fake.sceneEvents.length, 1);
});

test('an unknown widget action is refused', async (t) => {
  const { gladys, watcher } = await setup(t);
  await assert.rejects(
    widget.action(gladys, { actionKey: 'nope', params: {}, settings: {}, config, watcher }),
    /Unknown widget action/,
  );
});

test('refreshWidgets nudges every widget', () => {
  const gladys = createFakeGladys();
  refreshWidgets(gladys);
  assert.deepEqual(gladys.fake.widgetRefreshes, [LATEST_POSTS_WIDGET]);
});
