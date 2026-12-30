Comment threads are more useful when people know they got an answer. EmDash shows comments and replies, but it does not tell a commenter when someone responds. This plugin fills that gap: when a reply is published, it emails the author of the parent comment.

- Sends one email per reply through the email provider already configured in **Settings → Email** — the built-in SMTP transport works out of the box, no third-party account or API key.
- Works with moderation: a reply held for review triggers the email when you approve it.
- The email includes the reply text, the original comment, and a direct link to the reply (`#comment-<id>`) so the recipient can read the thread in context.
- Skips self-replies, unapproved or missing parent comments, and invalid addresses.
- Each reply is notified at most once, even if a comment is later marked as spam and approved again.
- No configuration needed: install it and it runs. No outbound network requests.
