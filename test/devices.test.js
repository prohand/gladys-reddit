import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DEVICE_FEATURE_CATEGORIES, DEVICE_FEATURE_TYPES } from '@gladysassistant/integration-sdk';
import { createFakeGladys } from '@gladysassistant/integration-sdk/testing';
import { normalizeConfig } from '../src/config.js';
import { buildDiscoveredDevices, resolveSubreddit } from '../src/devices/index.js';
import {
  FEATURE,
  latestPostStates,
  subredditFromExternalId,
  subredditIds,
} from '../src/devices/subreddit.js';
import { toPost } from '../src/reddit.js';
import { CONFIGURED, redditPost } from './helpers.js';

const gladys = createFakeGladys();
const config = normalizeConfig(CONFIGURED);

test('one device per configured subreddit', () => {
  const devices = buildDiscoveredDevices(gladys, config);
  assert.deepEqual(
    devices.map((device) => device.name),
    ['r/homeautomation', 'r/selfhosted'],
  );
  assert.deepEqual(buildDiscoveredDevices(gladys, normalizeConfig()), []);
});

test('Gladys accepts the discovery payload', async () => {
  // The SDK fake checks the payload like the host API does: a refusal is a
  // 400 for the WHOLE list.
  const fresh = createFakeGladys();
  await fresh.publishDiscoveredDevices(buildDiscoveredDevices(fresh, config));
  assert.equal(fresh.fake.discoveredDevices.length, 2);
});

test('every feature carries the columns Gladys needs to create it', () => {
  for (const device of buildDiscoveredDevices(gladys, config)) {
    for (const feature of device.features) {
      const where = `${device.name} / ${feature.name}`;
      assert.ok(typeof feature.name === 'string' && feature.name.length > 0, `${where}: name`);
      assert.ok(Number.isFinite(feature.min), `${where}: min`);
      assert.ok(Number.isFinite(feature.max), `${where}: max`);
      assert.ok(feature.min <= feature.max, `${where}: min must not exceed max`);
      assert.equal(typeof feature.read_only, 'boolean', `${where}: read_only`);
      assert.equal(typeof feature.has_feedback, 'boolean', `${where}: has_feedback`);
      assert.equal(feature.category, DEVICE_FEATURE_CATEGORIES.TEXT);
      assert.equal(feature.type, DEVICE_FEATURE_TYPES.TEXT.TEXT);
    }
  }
});

test('the subreddit devices are not polled by Gladys (the watcher has its own timer)', () => {
  for (const device of buildDiscoveredDevices(gladys, config)) {
    assert.equal(device.poll_frequency, undefined);
  }
});

test('external ids do not depend on the spelling typed by the user', () => {
  // External ids are forever: "r/HomeAutomation" and "homeautomation" are
  // the same subreddit, so the same device.
  assert.equal(
    subredditIds(gladys, 'HomeAutomation').device,
    subredditIds(gladys, 'homeautomation').device,
  );
  assert.equal(
    subredditIds(gladys, 'homeautomation').device,
    'ext:test-integration:subreddit:homeautomation',
  );
});

test('a device external_id resolves back to its subreddit', () => {
  const id = subredditIds(gladys, 'SelfHosted').device;
  assert.equal(subredditFromExternalId(gladys, id), 'selfhosted');
  assert.equal(
    resolveSubreddit(gladys, normalizeConfig({ subreddits: 'SelfHosted' }), id),
    'SelfHosted',
  );
  assert.equal(resolveSubreddit(gladys, normalizeConfig(), id), 'selfhosted');
  assert.equal(subredditFromExternalId(gladys, 'ext:other:subreddit:x'), null);
  assert.equal(subredditFromExternalId(gladys, 'ext:test-integration:subreddit:../x'), null);
  assert.equal(subredditFromExternalId(gladys, undefined), null);
});

test('the latest post states are texts, bounded in length', async () => {
  const post = toPost(redditPost('a', { title: 'x'.repeat(400) }).data);
  const states = latestPostStates(gladys, 'homeautomation', post);
  const ids = subredditIds(gladys, 'homeautomation');
  assert.deepEqual(
    states.map((state) => state.device_feature_external_id),
    [ids.feature(FEATURE.TITLE), ids.feature(FEATURE.AUTHOR), ids.feature(FEATURE.URL)],
  );
  assert.equal(states[0].text.length, 255);
  assert.equal(states[1].text, 'alice');
  assert.equal(states[2].text, post.permalink);
  // The fake validates the states like Gladys does.
  const fresh = createFakeGladys();
  await fresh.publishStates(states);
  assert.equal(fresh.fake.lastState(ids.feature(FEATURE.AUTHOR)), 'alice');
});
