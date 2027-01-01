# Comment Reply Notifications

An [EmDash CMS](https://emdashcms.com) plugin that emails the author of a comment when someone replies to it. It ships in two editions that share the same notification logic:

- **Sandboxed (registry) edition** — installed from the EmDash plugin registry / admin, runs in the sandbox runner. Emails are in English.
- **Native (trusted) edition** — registered in `astro.config.mjs` as `comment-reply-notify/native`; no sandbox runner or Worker Loader needed. Email subject, text and HTML follow `ctx.site.locale` (Simplified Chinese / English, English fallback).

EmDash shows comment replies but does not tell a commenter when someone responds. This plugin fills that gap by sending one email per reply through the email provider already configured in the site (Settings → Email, e.g. the built-in SMTP transport). No external service, no API key, no network access.

## What it does

- **Reply notifications.** When an approved reply is created, the author of the parent comment gets an email with the reply text, the original comment, and a direct link to the reply (`#comment-<id>`).
- **Works with moderation.** If the reply is held for review, the email goes out when a moderator approves it. Comments approved on creation are notified immediately.
- **Once per reply.** A KV marker per notified comment guarantees no duplicate emails, even after a comment is marked as spam and approved again.
- **Quiet when it should be.** Top-level comments, self-replies (same address as the parent author), unapproved or missing parent comments, and invalid addresses produce no email.
- **Safe by construction.** User content is HTML-escaped in the HTML part, control characters are stripped from the subject, and the recipient's address never appears in the message body.

## Trust & security model

- **Sandboxed (registry) edition**: runs in the EmDash sandbox and is limited to the declared capabilities.
- **Native (trusted) edition**: bundled into your Worker and runs with the **same privileges as the Worker** (not sandboxed). The capability list documents APIs used, not an isolation boundary. For the native entry, review the source before installing and pin a commit or tag in production.

## Requirements

- An email provider configured in EmDash: **Admin → Settings → Email** (for example the built-in SMTP transport). Without one, the plugin is a no-op (it logs a warning and skips sending).
- Sandboxed edition only: a sandbox runner (on Cloudflare Workers: Workers Paid plan with the `LOADER` binding).
- Native edition: EmDash ≥ 1.8 (tested with 1.8.0); no sandbox runner is required.

## Permissions (native)

| Capability | Reason |
| --- | --- |
| `users:read` | Required by EmDash to register the `comment:*` hooks. |
| `comments:read` | Read the parent comment (author name, email, body). |
| `content:read` | Resolve the post title and public URL. |
| `email:send` | Send the notification through the configured provider. |

No `network:request`, no content writes, no storage collections.

## Install

### Sandboxed edition (registry)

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

### Native edition (trusted plugin, used by biliko.net)

1. Add the repository as a GitHub dependency. **Pin a commit or tag** for reproducible, reviewable installs:

```json
{
	"dependencies": {
		"comment-reply-notify": "github:BilikoX/comment-reply-notify#<commit-or-tag>"
	}
}
```

Omit the ref (`"github:BilikoX/comment-reply-notify"`) only if you deliberately want every install to track the default branch.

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

3. Development note: the native entry is TypeScript source, so Vite's dev dependency optimizer may fail to pre-bundle it. Add it to `optimizeDeps.exclude` (not needed for production builds):

```js
export default defineConfig({
	// ...
	vite: {
		optimizeDeps: {
			exclude: ["comment-reply-notify"],
		},
	},
});
```

4. Build and deploy the site.

The native entry localizes email subject/text/HTML for Simplified Chinese and English using `ctx.site.locale` (other locales fall back to English). The sandboxed registry edition remains unchanged.

## Usage

### For site owners

1. Configure the email transport: **Admin → Settings → Email** (SMTP host/port/user/password, etc.). Check that EmDash can send mail (a test send if available).
2. Install the plugin (sandboxed via Registry, or native via the config above). The email transport is detected automatically; there is nothing else to configure.
3. When a reply is published, the parent comment's author receives one email containing the reply, the original comment and a link to the reply. The email is skipped for top-level comments, self-replies, invalid addresses, unapproved parents, or comments not yet approved (it is sent later if the reply is held for moderation and approved).

### For readers

Nothing to do — replies they receive arrive as normal emails with a link to the comment thread.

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

For a local one-off publish instead, run `pnpm run login -- <your-handle>` and `pnpm run release`.

## Version bumps

Bump `version` in `package.json` for every release; `emdash-plugin.jsonc` deliberately omits `version` so there is a single source of truth. Bump major for breaking changes, minor for new hooks or routes, patch for fixes.

Always bump the version when `capabilities`, `allowedHosts` or `storage` change: installed users consented to the old trust contract.

## Related

- [`comment-reply-button`](https://github.com/BilikoX/comment-reply-button) — a trusted **native** EmDash plugin that adds the per-comment **Reply** button and inline reply form on post pages. It uses the `page:fragments` hook, which is only available to trusted native plugins, so it cannot be bundled into this sandboxed package and lives in its own repository. The two plugins are independent — install whichever you need.
- [`comment-images`](https://github.com/BilikoX/comment-images) — trusted native plugin for image comments.
- This repository is primarily the **sandboxed** edition of Comment Reply Notifications, built for the EmDash plugin registry. A **native** entrypoint (`comment-reply-notify/native`) is also provided for trusted-plugin sites such as [biliko.net](https://biliko.net); both editions share the same notification logic.

## License

MIT
