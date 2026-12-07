// -----------------------------------------------------------------------------
// The whole integration, wired by src/app.js on the SDK's fake Gladys: Gladys
// connects, sends the configuration, calls the actions, the scene action and
// the widget — Reddit being the fake of test/helpers.js.
// -----------------------------------------------------------------------------

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validateWidgetContent } from '@gladysassistant/integration-sdk';
import { createFakeGladys } from '@gladysassistant/integration-sdk/testing';
import { registerHandlers } from '../src/app.js';
import { subredditIds } from '../src/devices/subreddit.js';
import { CONFIGURED, memoryStore, mockReddit, redditPost } from './helpers.js';

const T0 = 1_765_000_000;

async function start(t, { config = CONFIGURED, listings } = {}) {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const reddit = mockReddit(t, {
    listings: { homeautomation: [redditPost('a')], selfhosted: [], ...listings },
  });
  const gladys = createFakeGladys({ config });
  const app = registerHandlers(gladys, { store: memoryStore() });
  // Run the timers the watcher arms, and let its promises settle.
  const settle = async (ms = 0) => {
    t.mock.timers.tick(ms);
    for (let i = 0; i < 30; i += 1) {
      await new Promise((resolve) => setImmediate(resolve));
    }
  };
  await gladys.connect();
  await settle();
  t.after(() => app.watcher.stop());
  return { reddit, gladys, app, settle };
}

test('on connection: devices published, subreddits checked, status connected', async (t) => {
  const { gladys, reddit } = await start(t);
  assert.deepEqual(
    gladys.fake.discoveredDevices.map((device) => device.name),
    ['r/homeautomation', 'r/selfhosted'],
  );
  assert.equal(reddit.listingRequests().length, 2);
  assert.deepEqual(gladys.fake.connectionStatus, { connected: true });
  assert.ok(gladys.fake.widgetRefreshes.includes('latest_posts'));
});

test('a post published between two checks fires new_post', async (t) => {
  const { gladys, reddit, settle } = await start(t);
  reddit.listings.homeautomation = [redditPost('b', { created_utc: T0 + 60 }), redditPost('a')];
  await settle(300_000);
  assert.deepEqual(
    gladys.fake.sceneEvents.map((event) => [event.key, event.data.title]),
    [['new_post', 'Post b']],
  );
});

test('a scan re-publishes the subreddit devices', async (t) => {
  const { gladys } = await start(t);
  await gladys.fake.scanRequest();
  assert.equal(gladys.fake.discoveredDevices.length, 2);
});

test('a configuration change re-publishes the devices and checks right away', async (t) => {
  const { gladys, reddit, settle } = await start(t, { listings: { linux: [] } });
  await gladys.fake.configUpdated({ ...CONFIGURED, subreddits: 'linux' });
  await settle();
  assert.deepEqual(
    gladys.fake.discoveredDevices.map((device) => device.name),
    ['r/linux'],
  );
  assert.equal(reddit.listingRequests().at(-1).url.pathname, '/r/linux/new');
});

test('a created device receives the latest post without waiting for a check', async (t) => {
  const { gladys } = await start(t);
  const device = gladys.fake.discoveredDevices[0];
  const before = gladys.fake.states.length;
  await gladys.fake.deviceCreated({ ...device, id: 'uuid-1' });
  assert.equal(gladys.fake.states.length, before + 3);
});

test('the connection test reports the readable subreddits', async (t) => {
  const { gladys } = await start(t, {
    config: { ...CONFIGURED, subreddits: 'homeautomation, gone, bad-name' },
  });
  const ack = await gladys.fake.action('test_connection', {});
  assert.equal(ack.success, true);
  const { en } = ack.data.message;
  assert.match(en, /Readable: r\/homeautomation\./);
  assert.match(en, /Not readable: r\/gone/);
  assert.match(en, /Ignored \(not a subreddit name\): bad-name/);
  assert.deepEqual(Object.keys(ack.data.message).sort(), ['de', 'en', 'es', 'fr']);
});

test('the connection test explains missing credentials', async (t) => {
  const { gladys } = await start(t, { config: { subreddits: 'homeautomation' } });
  const ack = await gladys.fake.action('test_connection', {});
  assert.equal(ack.success, false);
  assert.match(ack.error, /client id and secret/);
  assert.equal(gladys.fake.connectionStatus.connected, false);
});

test('the connection test never shows the secrets', async (t) => {
  const { gladys, reddit } = await start(t, {
    config: { ...CONFIGURED, username: 'alice', password: 'hunter2' },
  });
  reddit.token = { error: 'invalid_grant' };
  reddit.status.homeautomation = 401;
  const ack = await gladys.fake.action('test_connection', {});
  assert.equal(ack.success, false);
  assert.ok(!ack.error.includes('hunter2'));
  assert.ok(!ack.error.includes('app-secret'));
});

test('Gladys runs the get_latest_post scene action', async (t) => {
  const { gladys } = await start(t);
  const ack = await gladys.fake.sceneAction('get_latest_post', {
    device: subredditIds(gladys, 'homeautomation').device,
  });
  assert.equal(ack.success, true);
  assert.equal(ack.data.outputs.title, 'Post a');
  assert.equal(ack.data.outputs.found, true);
});

test('Gladys pulls the latest_posts widget and taps its button', async (t) => {
  const { gladys } = await start(t);
  const ack = await gladys.fake.widgetGet('latest_posts', { settings: {}, language: 'fr' });
  assert.equal(ack.success, true);
  const { content } = ack.data;
  assert.deepEqual(validateWidgetContent(content), []);

  const tap = await gladys.fake.widgetAction('latest_posts', 'refresh', {}, { settings: {} });
  assert.equal(tap.success, true);
});

test('a disconnection stops the checks', async (t) => {
  const { gladys, reddit, settle } = await start(t);
  const before = reddit.listingRequests().length;
  await gladys.disconnect();
  await settle(3_600_000);
  assert.equal(reddit.listingRequests().length, before);
});
