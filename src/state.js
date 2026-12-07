// -----------------------------------------------------------------------------
// What the integration remembers between two restarts: for each subreddit,
// the date of the newest post already seen and the ids of the last posts read.
// Without it, a restart would either replay the whole listing as "new posts"
// or miss the posts published while the container was stopped.
//
// The container rootfs is read-only: the file lives under /data, the one
// writable volume. A failure to read or write it is logged and never stops the
// integration (it then simply starts from the current listing).
// -----------------------------------------------------------------------------

import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import { createLogger } from '@gladysassistant/integration-sdk';

const logger = createLogger({ name: 'state' });

export const DEFAULT_STATE_FILE = '/data/reddit-state.json';

// Enough to recognize the posts of a 100-post listing reshuffled by votes.
const MAX_IDS = 200;

/**
 * @param {string} [filePath]
 */
export function createStateStore(filePath = DEFAULT_STATE_FILE) {
  /** @type {Record<string, { newest: number, ids: string[] }>} */
  let entries = {};
  let writeWarned = false;

  return {
    async load() {
      try {
        const parsed = JSON.parse(await readFile(filePath, 'utf8'));
        entries = parsed && typeof parsed === 'object' ? (parsed.subreddits ?? {}) : {};
      } catch (err) {
        if (err.code !== 'ENOENT') {
          logger.warn(`State file unreadable, starting fresh: ${err.message}`);
        }
        entries = {};
      }
    },

    /** @returns {{ newest: number, ids: string[] } | undefined} */
    get(subreddit) {
      return entries[subreddit.toLowerCase()];
    },

    set(subreddit, { newest, ids }) {
      entries[subreddit.toLowerCase()] = { newest, ids: ids.slice(0, MAX_IDS) };
    },

    async save() {
      try {
        await mkdir(dirname(filePath), { recursive: true });
        // Write then rename: a crash never leaves a half-written file.
        const tmp = `${filePath}.tmp`;
        await writeFile(tmp, JSON.stringify({ subreddits: entries }));
        await rename(tmp, filePath);
      } catch (err) {
        if (!writeWarned) {
          writeWarned = true;
          logger.warn(
            `State file not writable, new posts may replay after a restart: ${err.message}`,
          );
        }
      }
    },
  };
}
