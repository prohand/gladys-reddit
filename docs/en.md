# Reddit

Watch subreddits in Gladys: every new post can start a scene, and a dashboard widget lists the latest posts. The Gladys counterpart of the Home Assistant "Reddit" integration.

## Installation

1. In Gladys, open **Integrations**, then the external integrations store.
2. Search for **Reddit** and click **Install**.
3. Wait for the container to start: the integration shows up in the list.

## Create a Reddit app

Reddit only answers registered apps. It takes one minute and it is free:

1. Log in to Reddit, then open [reddit.com/prefs/apps](https://www.reddit.com/prefs/apps).
2. Click **create another app…** (or **are you a developer? create an app…**).
3. Give it a name (e.g. `gladys`), choose the **script** type, and type any redirect URI, e.g. `http://localhost:8080`.
4. Click **create app**. The **client id** is the string shown under "personal use script", the **secret** is next to "secret".

Using the Reddit API is subject to the [Reddit Data API terms](https://support.reddithelp.com/hc/en-us/articles/16160319875092-Reddit-Data-API-Wiki).

## Configuration

Open the **Configuration** tab of the integration:

- **Client id** and **Client secret**: those of the app created above.
- **Username** and **Password** (optional): leave them empty to read the public subreddits as the app alone. Fill in the account that owns the app to read as that account, e.g. a private subreddit you are a member of. Accounts with two-factor authentication are not supported.
- **Subreddits**: the names separated by commas, with or without `r/` (e.g. `homeautomation, selfhosted`).
- **Sort posts by**: `New` (default) sees every post; `Hot`, `Top`, `Rising` and `Controversial` only see the posts that reach their list.
- **Posts read per subreddit** (1 to 100, default 10): raise it for a very active subreddit, so that no post slips between two checks.
- **Check interval** (60 to 3600 seconds, default 300).

Save, then click **Test the connection**: the integration says which subreddits it can read. Its status shows in the Configuration screen too (refused credentials, Reddit unreachable…).

## Devices

Go to the **Discover** tab: one device per subreddit (`r/<name>`) can be added. Each one has three text features: the **latest post** title, its **author** and its **link**.

The first check of a subreddit only takes note of its current posts: the following ones are the new posts. What the integration has already seen is kept in its data volume, so a restart neither replays the old posts nor misses those published meanwhile.

## Scenes and dashboards

- **Trigger "New Reddit post"**: starts a scene for each new post. Optional filter: the subreddit. Variables available to the actions: subreddit, title, author, link to the post, shared link, text, flair, score, comments — e.g. to send yourself a message "New post in r/{{subreddit}}: {{title}}".
- **Action "Get the latest Reddit post"**: reads the most recent post of a subreddit and gives the next actions its title, author, links, score, comments and date, plus "post found" to test with a condition.
- **Widget "Latest Reddit posts"**: the latest posts of all your subreddits (or of the one chosen in the widget settings), with their score; tap a post to read its text and open it on Reddit. The **Check now** button reads the subreddits immediately.

## Help

A question or a problem? Ask on the [Gladys community forum](https://community.gladysassistant.com) or open an issue on the [GitHub repository](https://github.com/prohand/gladys-reddit/issues).
