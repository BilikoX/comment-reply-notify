## Requirements

- An EmDash site with **an email provider configured** (Settings → Email). The plugin uses whichever provider is active, including the built-in SMTP transport.
- A **sandbox runner**. On Cloudflare Workers this needs the Workers Paid plan and the `LOADER` (Worker Loader) binding; sites already using the registry or other sandboxed plugins have this set up.

## Install from the registry (recommended)

1. In the EmDash admin, open **Registry** and search for **Comment Reply Notifications**.
2. Open the plugin, pick the latest release and review its permissions.
3. Select **Install**, then confirm the consent dialog.
4. Make sure the plugin is enabled under **Plugins**.

There are no settings to fill in afterwards.

## Install as a config-managed plugin

Add this package to your site's dependencies, then register it in `astro.config.mjs`:

```js
import { defineConfig } from "astro/config";
import cloudflare from "@astrojs/cloudflare";
import { d1, r2, sandbox } from "@emdash-cms/cloudflare";
import emdash from "emdash/astro";
import commentReplyNotify from "comment-reply-notify";

export default defineConfig({
  output: "server",
  adapter: cloudflare(),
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

On Cloudflare, also uncomment `LOADER: bindings.workerLoader()` in `cloudflare.config.ts` and keep `PluginBridge` exported from `src/worker.ts`.

## Verify it works

1. On a published post, leave a comment as a visitor with one email address.
2. Reply to it from a different email address (or signed in as the site admin).
3. The first commenter receives an email titled `New reply to your comment on "<post title>"` with a link to the reply.

With moderation enabled, the email is sent when the reply is approved instead of immediately.
