// -----------------------------------------------------------------------------
// Scene actions (SDK v0.14+, Gladys 5.1+).
//
// Each action is declared in the manifest `scene_actions` field and handled
// here, keyed by that same `key`; index.js registers every entry with
// `gladys.onSceneAction(key, ...)`.
//
// The scene TRIGGER (`new_post`) is fired by the watcher, see src/watcher.js.
//
// `get_latest_post` only READS Reddit: it never fires a scene event nor marks
// a post as seen, so a scene started by `new_post` can call it without looping
// through the integration.
// -----------------------------------------------------------------------------

import { createLogger } from '@gladysassistant/integration-sdk';
import { resolveSubreddit } from './devices/index.js';

const logger = createLogger({ name: 'scenes' });

export const GET_LATEST_POST_ACTION = 'get_latest_post';

// Outputs when the subreddit has no post at all: every declared key is set,
// so a scene can gate on `found` without reading undefined values.
const NO_POST = {
  found: false,
  title: '',
  author: '',
  url: '',
  link: '',
  score: 0,
  comments: 0,
  created_at: '',
};

export const SCENE_ACTIONS = {
  // The ack is awaited under the action's `timeout_seconds` (30 s in the
  // manifest): one token request plus one listing request fit.
  async [GET_LATEST_POST_ACTION](gladys, { fields, config, client }) {
    const subreddit = resolveSubreddit(gladys, config, fields.device);
    if (!subreddit) {
      // Throwing fails this action only: the scene logs it and continues.
      throw new Error('Choose a subreddit device of the Reddit integration');
    }
    logger.info(`Scene action ${GET_LATEST_POST_ACTION} <- r/${subreddit}`);
    // The "new" listing starts with the most recent post, never a pinned one.
    const [post] = await client.getPosts(config, subreddit, { sort: 'new', limit: 1 });
    if (!post) {
      return NO_POST;
    }
    return {
      found: true,
      title: post.title,
      author: post.author,
      url: post.permalink,
      link: post.url,
      score: post.score,
      comments: post.comments,
      created_at: new Date(post.created * 1000).toISOString(),
    };
  },
};
