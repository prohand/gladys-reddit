// -----------------------------------------------------------------------------
// Manifest actions: the buttons of the Configuration screen (`actions` field of
// gladys-assistant-integration.json), registered by index.js with
// `gladys.onAction(key, ...)`. The resolved message is displayed under the
// button; a thrown error is displayed too.
// -----------------------------------------------------------------------------

import { createLogger } from '@gladysassistant/integration-sdk';
import { hasCredentials } from './config.js';

const logger = createLogger({ name: 'actions' });

export const TEST_CONNECTION_ACTION = 'test_connection';

const list = (names) => names.map((name) => `r/${name}`).join(', ');

export const ACTIONS = {
  // Reads one post of every configured subreddit, without touching what the
  // watcher remembers: a test never fires a scene event.
  async [TEST_CONNECTION_ACTION](gladys, { config, client }) {
    logger.info(`Action ${TEST_CONNECTION_ACTION}`);
    if (!hasCredentials(config)) {
      throw new Error('Fill in the client id and secret of your Reddit app, then save.');
    }
    if (config.subredditList.length === 0) {
      throw new Error('Add at least one subreddit to watch, then save.');
    }
    const readable = [];
    const failed = [];
    for (const subreddit of config.subredditList) {
      try {
        await client.getPosts(config, subreddit, { limit: 1 });
        readable.push(subreddit);
      } catch (err) {
        if (err.code === 'auth') {
          // Shown under the button: the reason, never the credentials.
          throw new Error(`Reddit refused the connection: ${err.message}.`, { cause: err });
        }
        failed.push(`r/${subreddit} (${err.message})`);
      }
    }
    if (readable.length === 0) {
      throw new Error(`No subreddit could be read: ${failed.join('; ')}.`);
    }
    const ok = list(readable);
    const ko = failed.join('; ');
    const ignored = config.invalidSubreddits.join(', ');
    return {
      en: `Connected to Reddit. Readable: ${ok}.${ko ? ` Not readable: ${ko}.` : ''}${ignored ? ` Ignored (not a subreddit name): ${ignored}.` : ''}`,
      fr: `Connecté à Reddit. Lisibles : ${ok}.${ko ? ` Illisibles : ${ko}.` : ''}${ignored ? ` Ignorés (pas un nom de subreddit) : ${ignored}.` : ''}`,
      de: `Mit Reddit verbunden. Lesbar: ${ok}.${ko ? ` Nicht lesbar: ${ko}.` : ''}${ignored ? ` Ignoriert (kein Subreddit-Name): ${ignored}.` : ''}`,
      es: `Conectado a Reddit. Legibles: ${ok}.${ko ? ` No legibles: ${ko}.` : ''}${ignored ? ` Ignorados (no es un nombre de subreddit): ${ignored}.` : ''}`,
    };
  },
};
