# Comment Reply Notifications

A sandboxed plugin for [EmDash CMS](https://emdashcms.com) that emails the author of a comment when someone replies to it.

EmDash shows comment replies but does not tell a commenter when someone responds. This plugin fills that gap by sending one email per reply through the email provider already configured in the site (Settings → Email, e.g. the built-in SMTP transport). No external service, no API key, no network access.

## What it does

- **Reply notifications.** When an approved reply is created, the author of the parent comment gets an email with the reply text, the original comment, and a direct link to the reply (`#comment-<id>`).
- **Works with moderation.** If the reply is held for review, the email goes out when a moderator approves it. Comments approved on creation are notified immediately.
- **Once per reply.** A KV marker per notified comment guarantees no duplicate emails, even after a comment is marked as spam and approved again.
- **Quiet when it should be.** Top-level comments, self-replies (same address as the parent author), unapproved or missing parent comments, and invalid addresses produce no email.
- **Safe by construction.** User content is HTML-escaped in the HTML part, control characters are stripped from the subject, and the recipient's address never appears in the message body.

## Permissions

| Capability | Reason |
| --- | --- |
| `users:read` | Required by EmDash to register the `comment:*` hooks. |
| `comments:read` | Read the parent comment (author name, email, body). |
| `content:read` | Resolve the post title and public URL. |
| `email:send` | Send the notification through the configured provider. |

No `network:request`, no content writes, no storage collections.

## Install

From the EmDash admin: **Registry → Comment Reply Notifications → Install**. The site needs an email provider and a sandbox runner (on Cloudflare Workers: the Workers Paid plan with the `LOADER` binding).

Or as a config-managed plugin:

```js
// astro.config.mjs
import commentReplyNotify from "comment-reply-notify";

export default defineConfig({
  integrations: [
    emdash({
      database: d1({ binding: "DB" }),
      storage: r2({ binding: "MEDIA" }),
      sandboxed: [commentReplyNotify],
      sandboxRunner: sandbox(),
    }),
  ],
});
```

## Native edition (trusted plugin)

This repository also ships a **native** entrypoint at `comment-reply-notify/native` for sites that register trusted native plugins in `astro.config.mjs` (no sandbox runner / Worker Loader needed):

1. Add the repository as a GitHub dependency (pin a commit):

```json
{
	"dependencies": {
		"comment-reply-notify": "github:BilikoX/comment-reply-notify#<commit>"
	}
}
```

2. Register it in `astro.config.mjs`:

```js
emdash({
	database: d1({ binding: "DB" }),
	storage: r2({ binding: "MEDIA" }),
	plugins: [
		{
			id: "comment-reply-notify",
			displayName: "Comment Reply Notifications",
			description: "Email the author of a comment when someone replies to it.",
			version: "0.1.0",
			format: "native",
			entrypoint: "comment-reply-notify/native",
		},
	],
});
```

The native entry shares the notification logic and additionally localizes email subject/text/HTML for Simplified Chinese and English using `ctx.site.locale` (other locales fall back to English). The sandboxed registry edition remains unchanged.

## Develop

```sh
pnpm install
pnpm run validate
pnpm run typecheck
pnpm run test
pnpm run build
```

`pnpm run test` builds the plugin and runs the suite in workerd through Worker Loader, using EmDash's production sandbox wrapper and host bridge with a capturing email transport.

## Release

This repository publishes through the EmDash release service from GitHub Actions (`.github/workflows/emdash-release.yml`). To cut a release, bump `version` in `package.json`, commit, then tag and push:

```sh
git tag comment-reply-notify@0.1.0
git push origin comment-reply-notify@0.1.0
```

For a local one-off publish instead, run `pnpm run login -- <your-handle>` and `pnpm run publish`.

## Version bumps

Bump `version` in `package.json` for every release; `emdash-plugin.jsonc` deliberately omits `version` so there is a single source of truth. Bump major for breaking changes, minor for new hooks or routes, patch for fixes.

Always bump the version when `capabilities`, `allowedHosts` or `storage` change: installed users consented to the old trust contract.

## Related

- [`comment-reply-button`](https://github.com/BilikoX/comment-reply-button) — a trusted **native** EmDash plugin that adds the per-comment **Reply** button and inline reply form on post pages. It uses the `page:fragments` hook, which is only available to trusted native plugins, so it cannot be bundled into this sandboxed package and lives in its own repository. The two plugins are independent — install whichever you need.
- This repository is primarily the **sandboxed** edition of Comment Reply Notifications, built for the EmDash plugin registry. A **native** entrypoint (`comment-reply-notify/native`) is also provided for trusted-plugin sites such as [biliko.net](https://biliko.net); both editions share the same notification logic.

## License

MIT
