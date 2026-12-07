import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normalizeConfig } from '../src/config.js';
import {
  createRedditClient,
  isSubredditName,
  parseSubreddits,
  RedditError,
  toPost,
  USER_AGENT,
} from '../src/reddit.js';
import { CONFIGURED, mockReddit, redditPost } from './helpers.js';

const config = normalizeConfig(CONFIGURED);

test('parseSubreddits accepts names, r/ prefixes and Reddit URLs', () => {
  assert.deepEqual(
    parseSubreddits('a_b, r/Linux https://www.reddit.com/r/france/ old.reddit.com/r/x').valid,
    ['a_b', 'Linux', 'france'],
  );
  assert.deepEqual(parseSubreddits('').valid, []);
  assert.equal(isSubredditName('homeautomation'), true);
  assert.equal(isSubredditName('../etc'), false);
  assert.equal(isSubredditName('a'.repeat(22)), false);
});

test('toPost keeps what the integration needs, with an absolute permalink', () => {
  const post = toPost(
    redditPost('abc', { selftext: 'Hello', link_flair_text: 'Help', over_18: true }).data,
  );
  assert.deepEqual(post, {
    id: 'abc',
    subreddit: 'homeautomation',
    title: 'Post abc',
    author: 'alice',
    permalink: 'https://www.reddit.com/r/homeautomation/comments/abc/post_abc/',
    url: 'https://www.reddit.com/r/homeautomation/comments/abc/post_abc/',
    body: 'Hello',
    score: 12,
    comments: 3,
    created: 1_765_000_000,
    flair: 'Help',
    nsfw: true,
    stickied: false,
  });
});

test('without an account, the client uses the client credentials grant', async (t) => {
  const reddit = mockReddit(t, { listings: { homeautomation: [redditPost('a')] } });
  const client = createRedditClient();
  const posts = await client.getPosts(config, 'homeautomation');
  assert.equal(posts.length, 1);

  const [tokenRequest] = reddit.tokenRequests();
  assert.equal(tokenRequest.init.method, 'POST');
  assert.equal(tokenRequest.init.body.get('grant_type'), 'client_credentials');
  assert.equal(
    tokenRequest.init.headers.Authorization,
    `Basic ${Buffer.from('app-id:app-secret').toString('base64')}`,
  );

  const [listing] = reddit.listingRequests();
  assert.equal(listing.url.pathname, '/r/homeautomation/new');
  assert.equal(listing.url.searchParams.get('limit'), '10');
  assert.equal(listing.url.searchParams.get('raw_json'), '1');
  assert.equal(listing.init.headers.Authorization, 'bearer token-1');
  assert.equal(listing.init.headers['User-Agent'], USER_AGENT);
  assert.equal(listing.init.redirect, 'manual');
});

test('with an account, the client uses the password grant', async (t) => {
  const reddit = mockReddit(t, { listings: { homeautomation: [] } });
  const client = createRedditClient();
  await client.getPosts(
    normalizeConfig({ ...CONFIGURED, username: 'alice', password: 'pw' }),
    'homeautomation',
  );
  const body = reddit.tokenRequests()[0].init.body;
  assert.equal(body.get('grant_type'), 'password');
  assert.equal(body.get('username'), 'alice');
  assert.equal(body.get('password'), 'pw');
});

test('the token is reused until it expires or the credentials change', async (t) => {
  const reddit = mockReddit(t, { listings: { homeautomation: [] } });
  let clock = 0;
  const client = createRedditClient({ now: () => clock });
  await client.getPosts(config, 'homeautomation');
  await client.getPosts(config, 'homeautomation');
  assert.equal(reddit.tokenRequests().length, 1, 'cached');

  clock += 3600 * 1000;
  await client.getPosts(config, 'homeautomation');
  assert.equal(reddit.tokenRequests().length, 2, 'renewed before expiry');

  await client.getPosts(
    normalizeConfig({ ...CONFIGURED, client_secret: 'other' }),
    'homeautomation',
  );
  assert.equal(reddit.tokenRequests().length, 3, 'new credentials, new token');
});

test('the listing order and size follow the options', async (t) => {
  const reddit = mockReddit(t, { listings: { homeautomation: [] } });
  const client = createRedditClient();
  await client.getPosts(
    normalizeConfig({ ...CONFIGURED, sort_by: 'hot', maximum: 50 }),
    'homeautomation',
  );
  await client.getPosts(config, 'homeautomation', { sort: 'top', limit: 1 });
  const [hot, top] = reddit.listingRequests();
  assert.equal(hot.url.pathname, '/r/homeautomation/hot');
  assert.equal(hot.url.searchParams.get('limit'), '50');
  assert.equal(top.url.pathname, '/r/homeautomation/top');
  assert.equal(top.url.searchParams.get('limit'), '1');
});

test('a wrong password (200 invalid_grant) is an authentication error', async (t) => {
  mockReddit(t, { token: { error: 'invalid_grant' } });
  const client = createRedditClient();
  await assert.rejects(client.getPosts(config, 'homeautomation'), (err) => {
    assert.ok(err instanceof RedditError);
    assert.equal(err.code, 'auth');
    return true;
  });
});

test('a refused app id or secret is an authentication error', async (t) => {
  mockReddit(t, { tokenStatus: 401 });
  await assert.rejects(createRedditClient().getPosts(config, 'homeautomation'), { code: 'auth' });
});

test('a token refused by the API is renewed once', async (t) => {
  const reddit = mockReddit(t, { listings: { homeautomation: [redditPost('a')] } });
  const client = createRedditClient();
  await client.getPosts(config, 'homeautomation');
  reddit.status.homeautomation = 401;
  await assert.rejects(client.getPosts(config, 'homeautomation'), { code: 'auth' });
  assert.equal(reddit.tokenRequests().length, 2, 'one renewal, no loop');
});

test('missing, private and throttled subreddits get their own error code', async (t) => {
  mockReddit(t, {
    listings: {},
    status: { private_one: 403, banned_one: 404, busy: 429, broken: 500 },
  });
  const client = createRedditClient();
  await assert.rejects(client.getPosts(config, 'nowhere'), { code: 'not_found' });
  await assert.rejects(client.getPosts(config, 'banned_one'), { code: 'not_found' });
  await assert.rejects(client.getPosts(config, 'private_one'), { code: 'forbidden' });
  await assert.rejects(client.getPosts(config, 'busy'), { code: 'rate_limited' });
  await assert.rejects(client.getPosts(config, 'broken'), { code: 'http' });
  await assert.rejects(client.getPosts(config, 'not-valid'), { code: 'not_found' });
});

test('a network failure is reported as such', async (t) => {
  const reddit = mockReddit(t);
  reddit.down = true;
  await assert.rejects(createRedditClient().getPosts(config, 'homeautomation'), {
    code: 'network',
  });
});

test('the secret never shows in an error message', async (t) => {
  mockReddit(t, { token: { error: 'invalid_grant' } });
  const secretConfig = normalizeConfig({ ...CONFIGURED, username: 'u', password: 'hunter2' });
  await assert.rejects(createRedditClient().getPosts(secretConfig, 'homeautomation'), (err) => {
    assert.ok(!err.message.includes('hunter2'));
    assert.ok(!err.message.includes('app-secret'));
    return true;
  });
});
