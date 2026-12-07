import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_CONFIG, hasCredentials, normalizeConfig } from '../src/config.js';

test('normalizeConfig returns the defaults when called with no argument', () => {
  const config = normalizeConfig();
  for (const [key, value] of Object.entries(DEFAULT_CONFIG)) {
    assert.equal(config[key], value, key);
  }
  assert.deepEqual(config.subredditList, []);
  assert.deepEqual(config.invalidSubreddits, []);
});

test('normalizeConfig splits the subreddits typed by the user', () => {
  const config = normalizeConfig({
    subreddits: ' homeautomation, r/SelfHosted;/r/de\nHomeAutomation ',
  });
  assert.deepEqual(config.subredditList, ['homeautomation', 'SelfHosted', 'de']);
});

test('normalizeConfig keeps aside what cannot be a subreddit name', () => {
  const config = normalizeConfig({ subreddits: 'ok_name, not-a-name, x' });
  assert.deepEqual(config.subredditList, ['ok_name']);
  assert.deepEqual(config.invalidSubreddits, ['not-a-name', 'x']);
});

test('normalizeConfig coerces and bounds the numbers coming from a form', () => {
  const config = normalizeConfig({ maximum: '25', poll_frequency: '600' });
  assert.equal(config.maximum, 25);
  assert.equal(config.poll_frequency, 600);
  assert.equal(normalizeConfig({ maximum: 500 }).maximum, 100);
  assert.equal(normalizeConfig({ poll_frequency: 5 }).poll_frequency, 60);
  assert.equal(normalizeConfig({ poll_frequency: 'soon' }).poll_frequency, 300);
});

test('normalizeConfig falls back to the default order for an unknown one', () => {
  assert.equal(normalizeConfig({ sort_by: 'hot' }).sort_by, 'hot');
  assert.equal(normalizeConfig({ sort_by: 'best' }).sort_by, 'new');
});

test('normalizeConfig trims the identifiers but keeps the secrets as typed', () => {
  const config = normalizeConfig({
    client_id: ' id ',
    client_secret: ' s3cret ',
    username: ' u/alice ',
    password: ' pass ',
  });
  assert.equal(config.client_id, 'id');
  assert.equal(config.client_secret, ' s3cret ');
  assert.equal(config.username, 'alice');
  assert.equal(config.password, ' pass ');
});

test('hasCredentials needs the app id and secret, not the account', () => {
  assert.equal(hasCredentials(normalizeConfig()), false);
  assert.equal(hasCredentials(normalizeConfig({ client_id: 'id' })), false);
  assert.equal(hasCredentials(normalizeConfig({ client_id: 'id', client_secret: 's' })), true);
});
