## Permissions

The plugin requests the minimum capabilities it needs and nothing else:

| Capability | Why it is needed |
| --- | --- |
| `users:read` | Required by EmDash to register the `comment:afterCreate` and `comment:afterModerate` hooks. |
| `comments:read` | Reads the parent comment: its author's display name, email address and text. |
| `content:read` | Looks up the post title and public URL for the link in the email. |
| `email:send` | Sends the notification through your configured email provider. |

It requests no `network:request`, `content:write`, `comments:moderate` or storage collection, and makes no outbound network requests.

## Data handling

- The recipient's email address is used only as the `To:` address — never shown to the replier, never placed in the message body, never logged.
- Every user-supplied value (names, comment text, post title) is HTML-escaped before it is rendered into the HTML part; values placed in headers (subject) have control characters stripped, preventing header injection.
- Comment text is truncated to 500 characters in the email.
- State is limited to one key per notified reply in the plugin's key-value store (`reply-notified:<commentId>`, holding the send time and hook stage). Nothing else is stored.

## Abuse and duplicate protection

- Emails are sent only for `approved` comments: right after creation (moderation off or commenter auto-approved) or when a moderator approves a pending reply.
- A reply is notified at most once; re-approving a comment that was marked spam sends no second email.
- Self-replies, missing or unapproved parent comments, and invalid parent addresses produce no email.
- Failures are logged and swallowed: an email outage never blocks comment submission or moderation. A failed send is not marked, so a later approval retries it.

## Reporting a vulnerability

Email `admin@biliko.net` with a description and, if possible, steps to reproduce. Please report privately rather than in a public issue.
