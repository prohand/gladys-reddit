# Reddit

Watch subreddits in [Gladys Assistant](https://gladysassistant.com): every new Reddit post can start a scene, one device per subreddit carries its latest post, and a dashboard widget lists the latest posts. The Gladys counterpart of the Home Assistant [Reddit integration](https://www.home-assistant.io/integrations/reddit/).

_Surveillez des subreddits dans Gladys : chaque nouveau message Reddit peut lancer une scène._

An external integration for [Gladys Assistant](https://gladysassistant.com), built with the official SDK [`@gladysassistant/integration-sdk`](https://github.com/GladysAssistant/integration-sdk-js) (`^0.16.1`), from the [official JavaScript template](https://github.com/GladysAssistant/integration-template-js).

> Status: in development. Follow the progress in the [issues](https://github.com/prohand/gladys-reddit/issues).

## Install

From Gladys: **Integrations** → external integrations store → **Reddit** → **Install**.

User documentation: [English](docs/en.md) · [Français](docs/fr.md) · [Deutsch](docs/de.md) · [Español](docs/es.md).

## How it works

- `src/reddit.js`: Reddit API client (OAuth "script" app: password grant with an account, client credentials without).
- `src/watcher.js`: reads the subreddits every `poll_frequency` seconds, publishes the latest post states and fires the `new_post` scene trigger; what was seen is kept in `/data/reddit-state.json`.
- `src/scenes.js`: the `get_latest_post` scene action. `src/widgets.js`: the `latest_posts` widget. `src/actions.js`: the "Test the connection" button.
- `src/app.js`: the SDK handlers, registered by `index.js` before `connect()`, and by the tests on the SDK's fake Gladys.

## Develop

```bash
npm install
npm test
npm run lint
npm run format:check
```

Edit in the browser: https://github.dev/prohand/gladys-reddit · Open in a codespace: https://codespaces.new/prohand/gladys-reddit

The Docker image is published by the **Release** workflow as `ghcr.io/prohand/gladys-reddit:1.0.0`. SDK reference: [SDK README](https://github.com/GladysAssistant/integration-sdk-js#readme). Manifest and release process: [template README](https://github.com/GladysAssistant/integration-template-js#readme).

## License

[Apache-2.0](https://www.apache.org/licenses/LICENSE-2.0)
