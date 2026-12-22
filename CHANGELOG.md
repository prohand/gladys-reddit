# Changelog

All notable changes to this integration are documented in this file. The format
follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the project
uses [semantic versioning](https://semver.org/).

Describe each change under `## [Unreleased]` as you make it. The Release
workflow moves that section under the version it ships, and the section becomes
the notes of the version's GitHub Release.

## [Unreleased]

## [1.1.1] - 2026-12-22

- Maintenance release, no functional change.

## [1.1.0] - 2026-12-07

### Added

- First version of the Reddit integration, created from the Gladys JavaScript template.
- Watch subreddits through the Reddit API (OAuth "script" app, with or without the account that owns it): one device per subreddit with the title, author and link of its latest post.
- `new_post` scene trigger, fired once per new post with its subreddit, title, author, links, text, flair, score and comments; the posts already seen are remembered in `/data` across restarts.
- `get_latest_post` scene action: the most recent post of a subreddit, for the next actions of a scene.
- `latest_posts` dashboard widget: the latest posts of all or one subreddit, with a "Check now" button.
- "Test the connection" button in the Configuration screen, and connection status (refused credentials, Reddit unreachable).
- Manifest, widget and status texts in English, French, German and Spanish; user documentation in the four languages.

### Changed

- `@gladysassistant/integration-sdk` checked against the latest release: 0.16.1, already the version in use.
- Transports reduced to `cloud`: Reddit is only reachable online.

### Removed

- The template's demo devices, the Open-Meteo example driver and their manifest entries, tests and documentation.

[Unreleased]: https://github.com/prohand/gladys-reddit/compare/v1.1.1...HEAD
[1.1.1]: https://github.com/prohand/gladys-reddit/compare/v1.1.0...v1.1.1
[1.1.0]: https://github.com/prohand/gladys-reddit/releases/tag/v1.1.0
