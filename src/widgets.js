// -----------------------------------------------------------------------------
// Dashboard widgets (SDK v0.14+, Gladys 5.1+).
//
// `latest_posts` lists the latest posts of the watched subreddits (all of
// them, or the one chosen in the widget settings), each opening the core's
// detail panel with its text and a link to Reddit. A button checks the
// subreddits right away.
//
// The content is built from what the watcher already read (no Reddit request
// on a dashboard load); the watcher nudges the widget after every check.
// Each entry of WIDGETS is keyed by the widget `key` and exposes
// get(gladys, {...}) and action(gladys, {...}), registered by index.js.
// -----------------------------------------------------------------------------

import { createLogger, WIDGET_COLORS } from '@gladysassistant/integration-sdk';
import { resolveSubreddit } from './devices/index.js';

const logger = createLogger({ name: 'widgets' });

// Widget key, as declared in the manifest `widgets` field.
export const LATEST_POSTS_WIDGET = 'latest_posts';

// Keys of the `button` actions the content declares.
export const LATEST_POSTS_ACTIONS = { REFRESH: 'refresh' };

// The `list` display of a card-list holds at most 8 items.
const MAX_ITEMS = 8;
// Bounds of the vocabulary: texts beyond them are truncated by the core, so
// they are cut here with an ellipsis instead.
const LIMITS = { heading: 40, body: 300, title: 60, subtitle: 60, badge: 16, description: 2000 };
const MAX_URL = 2048;

const TEXTS = {
  openOnReddit: {
    en: 'Open on Reddit',
    fr: 'Ouvrir sur Reddit',
    de: 'Auf Reddit öffnen',
    es: 'Abrir en Reddit',
  },
  openLink: { en: 'Open the link', fr: 'Ouvrir le lien', de: 'Link öffnen', es: 'Abrir el enlace' },
  checkNow: {
    en: 'Check now',
    fr: 'Vérifier',
    de: 'Jetzt prüfen',
    es: 'Comprobar',
  },
  noPost: {
    en: 'No post read yet. Check that the subreddits are configured, or check now.',
    fr: "Aucun message lu pour l'instant. Vérifiez que des subreddits sont configurés, ou lancez une vérification.",
    de: 'Noch kein Beitrag gelesen. Prüfen Sie, ob Subreddits konfiguriert sind, oder prüfen Sie jetzt.',
    es: 'Aún no se ha leído ningún mensaje. Compruebe que hay subreddits configurados o compruebe ahora.',
  },
};

// How a subreddit that could not be read shows in the status list.
const ERROR_STATUS = {
  auth: {
    value: {
      en: 'Credentials refused',
      fr: 'Identifiants refusés',
      de: 'Zugang abgelehnt',
      es: 'Credenciales rechazadas',
    },
    color: WIDGET_COLORS.DANGER,
  },
  not_found: {
    value: { en: 'Not found', fr: 'Introuvable', de: 'Nicht gefunden', es: 'No encontrado' },
    color: WIDGET_COLORS.DANGER,
  },
  forbidden: {
    value: { en: 'Private', fr: 'Privé', de: 'Privat', es: 'Privado' },
    color: WIDGET_COLORS.WARNING,
  },
  rate_limited: {
    value: {
      en: 'Rate limited',
      fr: 'Trop de requêtes',
      de: 'Zu viele Anfragen',
      es: 'Límite alcanzado',
    },
    color: WIDGET_COLORS.WARNING,
  },
  network: {
    value: { en: 'Unreachable', fr: 'Injoignable', de: 'Nicht erreichbar', es: 'Inaccesible' },
    color: WIDGET_COLORS.WARNING,
  },
  default: {
    value: { en: 'Error', fr: 'Erreur', de: 'Fehler', es: 'Error' },
    color: WIDGET_COLORS.DANGER,
  },
};

const clip = (value, max) => (value.length > max ? `${value.slice(0, max - 1)}…` : value);

const isLinkable = (url) =>
  typeof url === 'string' && url.startsWith('https://') && url.length <= MAX_URL;

function formatScore(score) {
  if (Math.abs(score) >= 1000) {
    return `${(score / 1000).toFixed(1).replace(/\.0$/, '')}k`;
  }
  return String(score);
}

/** One card of the list: a post. */
export function postItem(post) {
  const links = [];
  if (isLinkable(post.permalink)) {
    links.push({ url: post.permalink, label: TEXTS.openOnReddit });
  }
  // A link post points elsewhere: offer the target too.
  if (isLinkable(post.url) && post.url !== post.permalink && !post.url.startsWith(post.permalink)) {
    links.push({ url: post.url, label: TEXTS.openLink });
  }
  const item = {
    title: clip(post.title || '—', LIMITS.title),
    subtitle: clip(`r/${post.subreddit} · u/${post.author}`, LIMITS.subtitle),
    badge: {
      text: clip(`▲ ${formatScore(post.score)}`, LIMITS.badge),
      color: post.score >= 100 ? WIDGET_COLORS.SUCCESS : WIDGET_COLORS.NEUTRAL,
    },
    links,
  };
  if (post.created > 0) {
    item.date = new Date(post.created * 1000).toISOString();
  }
  if (post.body) {
    item.description = clip(post.body, LIMITS.description);
  }
  return item;
}

/**
 * Build the content of the widget from the watcher snapshot.
 * @param {Array<{ subreddit: string, posts: object[], error: string | null }>} entries
 * @param {{ title: string, ttlSeconds: number }} options
 */
export function buildLatestPostsContent(entries, { title, ttlSeconds }) {
  const posts = entries
    .flatMap((entry) => entry.posts)
    .sort((a, b) => b.created - a.created)
    .slice(0, MAX_ITEMS);

  const components = [{ type: 'text', variant: 'heading', text: clip(title, LIMITS.heading) }];
  if (posts.length > 0) {
    components.push({ type: 'card-list', display: 'list', items: posts.map(postItem) });
  } else {
    components.push({ type: 'text', variant: 'body', text: TEXTS.noPost });
  }

  const failing = entries.filter((entry) => entry.error).slice(0, 10);
  if (failing.length > 0) {
    components.push({
      type: 'status',
      items: failing.map((entry) => ({
        label: clip(`r/${entry.subreddit}`, 40),
        icon: 'alert-triangle',
        ...(ERROR_STATUS[entry.error] ?? ERROR_STATUS.default),
      })),
    });
  }

  components.push({
    type: 'button',
    label: TEXTS.checkNow,
    icon: 'refresh-cw',
    style: 'secondary',
    action: { key: LATEST_POSTS_ACTIONS.REFRESH },
  });

  return {
    // The watcher nudges the widget after every check: the TTL is a safety net.
    ttl_seconds: Math.min(3600, Math.max(10, ttlSeconds)),
    components,
  };
}

function refreshToast({ checked, newPosts, errors }) {
  if (checked === 0) {
    return {
      en: 'No subreddit could be read: see the integration status.',
      fr: "Aucun subreddit n'a pu être lu : voyez l'état de l'intégration.",
      de: 'Kein Subreddit lesbar: siehe Status der Integration.',
      es: 'No se pudo leer ningún subreddit: vea el estado de la integración.',
    };
  }
  const failed = errors.length;
  return {
    en: `${checked} subreddit(s) checked, ${newPosts} new post(s)${failed ? `, ${failed} failed` : ''}.`,
    fr: `${checked} subreddit(s) vérifié(s), ${newPosts} nouveau(x) message(s)${failed ? `, ${failed} en échec` : ''}.`,
    de: `${checked} Subreddit(s) geprüft, ${newPosts} neue(r) Beitrag/Beiträge${failed ? `, ${failed} fehlgeschlagen` : ''}.`,
    es: `${checked} subreddit(s) comprobado(s), ${newPosts} mensaje(s) nuevo(s)${failed ? `, ${failed} con error` : ''}.`,
  };
}

export const WIDGETS = {
  [LATEST_POSTS_WIDGET]: {
    // `settings.subreddit` is the device chosen in the widget settings (a
    // `"source": "devices"` select), absent for all the subreddits.
    async get(gladys, { settings = {}, config, watcher }) {
      logger.debug(`onWidgetGet <- ${LATEST_POSTS_WIDGET}`);
      let entries = watcher.snapshot(config);
      let title = 'Reddit';
      if (settings.subreddit) {
        const subreddit = resolveSubreddit(gladys, config, settings.subreddit);
        entries = entries.filter(
          (entry) => subreddit && entry.subreddit.toLowerCase() === subreddit.toLowerCase(),
        );
        title = subreddit ? `r/${subreddit}` : title;
      }
      return buildLatestPostsContent(entries, { title, ttlSeconds: config.poll_frequency });
    },

    // Resolve a toast (≤ 200 characters). After a successful action the core
    // drops the cached content and every open dashboard refetches it.
    async action(gladys, { actionKey, config, watcher }) {
      logger.info(`onWidgetAction <- ${LATEST_POSTS_WIDGET}.${actionKey}`);
      if (actionKey === LATEST_POSTS_ACTIONS.REFRESH) {
        return refreshToast(await watcher.check(config));
      }
      // Throwing acks the action as failed: the message reaches the user.
      throw new Error(`Unknown widget action: ${actionKey}`);
    },
  },
};

/**
 * Freshness nudge: ask the core to re-pull every widget now instead of
 * waiting for the content TTL (rate-limited core-side, dropped silently while
 * disconnected).
 */
export function refreshWidgets(gladys) {
  for (const key of Object.keys(WIDGETS)) {
    gladys.requestWidgetRefresh(key);
  }
}
