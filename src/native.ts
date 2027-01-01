/**
 * Comment Reply Notifications — trusted native EmDash plugin.
 *
 * Emails the author of a comment when someone replies to it, reusing the
 * email provider already configured in EmDash (Settings → Email, e.g. the
 * built-in SMTP transport). No extra dependencies, no external services.
 *
 * How it works:
 *   - `comment:afterCreate` fires after a comment is stored. If the comment
 *     is already approved (signed-in users / returning commenters) and is a
 *     reply, the parent comment's author is notified right away.
 *   - `comment:afterModerate` fires when an admin changes a comment's status.
 *     When a pending reply is approved, the parent comment's author is
 *     notified then.
 *   - Each comment is notified at most once (marker kept in plugin KV).
 *
 * Notifications are skipped when:
 *   - the comment is top-level (no parent) or not approved yet;
 *   - the parent comment is missing or not approved;
 *   - the parent author's email is missing/invalid;
 *   - the replier is the same person as the parent author (self-reply).
 *
 * EmDash stores replies under the thread's root comment (`parentId` points
 * at the root), so the notification goes to the root comment's author.
 *
 * Privacy: the recipient's email address is never shown to the replier and
 * never placed in the message body; every user-supplied value is escaped
 * before being rendered into the HTML part.
 */

import { definePlugin } from "emdash";
import type { EmailMessage, PluginComment, PluginContext, StoredComment } from "emdash";
import {
	COMMENT_REPLY_NOTIFY_MESSAGES,
	formatMessage,
	resolveCommentLocale,
	type CommentLocale,
} from "./comment-i18n-lib";

export const PLUGIN_ID = "comment-reply-notify";
export const PLUGIN_VERSION = "1.0.0";

const MAX_EXCERPT_LENGTH = 500;
const MAX_NAME_LENGTH = 80;
const MAX_TITLE_LENGTH = 160;

// Control characters, including CR/LF, must never reach mail headers.
const CONTROL_CHARS_RE = /[\u0000-\u001f\u007f]+/g;
const WHITESPACE_RE = /\s+/g;
const EMAIL_RE = /^[^\s@<>()",;:\\]+@[^\s@<>()",;:\\]+\.[^\s@<>()",;:\\]+$/;

type EmailPluginOptions = Record<string, unknown>;

/**
 * Runtime entrypoint. EmDash's native loader imports `createPlugin` by name.
 */
export function createPlugin(_options: EmailPluginOptions = {}) {
	return definePlugin({
		id: PLUGIN_ID,
		displayName: "Comment Reply Notifications",
		description: "Email the author of a comment when someone replies to it.",
		version: PLUGIN_VERSION,
		capabilities: [
			// Required to register the comment:* hooks and read the replier's identity.
			"users:read",
			// Required for ctx.comments.get(parentId) — reads the parent author's email.
			"comments:read",
			// Required for ctx.content — resolves the post title and public URL.
			"content:read",
			// Required for ctx.email.send().
			"email:send",
		],
		hooks: {
			"comment:afterCreate": {
				priority: 100,
				timeout: 20_000,
				errorPolicy: "continue",
				handler: async (event, ctx) => {
					await notifyReply(ctx, event.comment, "created");
				},
			},
			"comment:afterModerate": {
				priority: 100,
				timeout: 20_000,
				errorPolicy: "continue",
				handler: async (event, ctx) => {
					if (event.newStatus !== "approved" || event.previousStatus === "approved") return;
					await notifyReply(ctx, event.comment, "approved");
				},
			},
		},
	});
}

export default createPlugin;

// ---------------------------------------------------------------------------
// Core
// ---------------------------------------------------------------------------

async function notifyReply(
	ctx: PluginContext,
	comment: StoredComment,
	stage: "created" | "approved",
): Promise<void> {
	try {
		if (comment.status !== "approved") return;
		if (!comment.parentId) return;

		if (!ctx.comments) {
			ctx.log.warn("comments:read capability missing; reply notification skipped", {
				commentId: comment.id,
			});
			return;
		}
		if (!ctx.email) {
			ctx.log.warn("No email provider configured; reply notification skipped", {
				commentId: comment.id,
			});
			return;
		}

		// Idempotency: a comment is notified at most once, even if a later
		// moderation change re-approves it.
		const markerKey = `reply-notified:${comment.id}`;
		let alreadyNotified = false;
		try {
			alreadyNotified = (await ctx.kv.get(markerKey)) != null;
		} catch (error) {
			ctx.log.warn("Could not read reply notification marker", {
				commentId: comment.id,
				error: errorMessage(error),
			});
		}
		if (alreadyNotified) return;

		const parent = await ctx.comments.get(comment.parentId);
		if (!parent) {
			ctx.log.warn("Parent comment not found; reply notification skipped", {
				commentId: comment.id,
				parentId: comment.parentId,
			});
			return;
		}
		if (parent.status !== "approved") return;

		const recipient = normalizeEmail(parent.authorEmail);
		if (!recipient) {
			ctx.log.warn("Parent comment has no valid email; reply notification skipped", {
				commentId: comment.id,
				parentId: parent.id,
			});
			return;
		}

		const replierEmail = normalizeEmail(comment.authorEmail);
		if (replierEmail && replierEmail.toLowerCase() === recipient.toLowerCase()) {
			return; // Self-reply: no notification.
		}

		const target = await resolveReplyTarget(ctx, comment);
		const locale = resolveCommentLocale(ctx.site?.locale);
		const message = buildReplyNotificationEmail({
			recipient,
			parent,
			reply: comment,
			url: target.url,
			title: target.title,
			siteName: safeSiteName(ctx, locale),
			locale,
		});

		await ctx.email.send(message);

		try {
			await ctx.kv.set(markerKey, { sentAt: new Date().toISOString(), stage });
		} catch (error) {
			// The email went out; failing to record the marker only risks a
			// duplicate on a later re-approval. Never fail the hook for this.
			ctx.log.warn("Reply notification sent but marker could not be stored", {
				commentId: comment.id,
				error: errorMessage(error),
			});
		}

		ctx.log.info("Reply notification sent", {
			commentId: comment.id,
			parentId: parent.id,
			stage,
		});
	} catch (error) {
		ctx.log.error("Reply notification failed", {
			commentId: comment.id,
			error: errorMessage(error),
		});
	}
}

interface ReplyTarget {
	url: string;
	title: string;
}

async function resolveReplyTarget(ctx: PluginContext, comment: StoredComment): Promise<ReplyTarget> {
	let title = "";
	let slug: string | null = null;
	let absoluteUrl: string | null = null;

	if (ctx.content) {
		try {
			const item = await ctx.content.get(comment.collection, comment.contentId);
			if (item) {
				if (typeof item.data?.title === "string") title = item.data.title;
				slug = item.slug;
			}
		} catch (error) {
			ctx.log.warn("Could not load content for reply notification", {
				collection: comment.collection,
				contentId: comment.contentId,
				error: errorMessage(error),
			});
		}

		if (typeof ctx.content.getPublicUrl === "function") {
			try {
				absoluteUrl = await ctx.content.getPublicUrl(comment.collection, comment.contentId);
			} catch (error) {
				ctx.log.warn("Could not resolve public URL for reply notification", {
					collection: comment.collection,
					contentId: comment.contentId,
					error: errorMessage(error),
				});
			}
		}
	}

	if (!absoluteUrl) {
		absoluteUrl = slug
			? ctx.url(`/${encodeURIComponent(comment.collection)}/${encodeURIComponent(slug)}`)
			: ctx.url("/");
	}

	const base = absoluteUrl.replace(/#.*$/, "");
	return {
		url: `${base}#comment-${encodeURIComponent(comment.id)}`,
		title: oneLine(title, MAX_TITLE_LENGTH),
	};
}

// ---------------------------------------------------------------------------
// Email
// ---------------------------------------------------------------------------

interface ReplyNotificationInput {
	recipient: string;
	parent: Pick<PluginComment, "authorName" | "body" | "authorEmail">;
	reply: Pick<StoredComment, "authorName" | "body" | "authorEmail">;
	url: string;
	title: string;
	siteName: string;
	/** BCP 47 locale tag or short code; defaults to English. */
	locale?: string | null;
}

export function buildReplyNotificationEmail(input: ReplyNotificationInput): EmailMessage {
	const { recipient, parent, reply, url, title } = input;
	const locale = resolveCommentLocale(input.locale);
	const messages = COMMENT_REPLY_NOTIFY_MESSAGES[locale];
	const siteName = oneLine(input.siteName, MAX_TITLE_LENGTH) || messages.defaultSiteName;

	const parentName =
		oneLine(parent.authorName, MAX_NAME_LENGTH) || messages.defaultNameParent;
	const replyName =
		oneLine(reply.authorName, MAX_NAME_LENGTH) || messages.defaultNameReply;
	const replyExcerpt = excerpt(reply.body);
	const parentExcerpt = excerpt(parent.body);
	const subjectTemplate = title ? messages.subjectTitle : messages.subjectNoTitle;
	const textReplyTemplate = title ? messages.replyLineTitle : messages.replyLineNoTitle;
	const htmlReplyTemplate = title ? messages.htmlReplyLineTitle : messages.htmlReplyLineNoTitle;
	const subject = oneLine(formatMessage(subjectTemplate, { title }), 200);

	const text = [
		formatMessage(messages.greeting, { parentName }),
		"",
		formatMessage(textReplyTemplate, { replyName, title }),
		"",
		quoteText(replyExcerpt),
		"",
		messages.originalLabel,
		quoteText(parentExcerpt),
		"",
		formatMessage(messages.viewText, { url }),
		"",
		formatMessage(messages.footer, { siteName }),
	].join("\n");

	const blockquote =
		'style="margin:12px 0;padding:8px 14px;border-left:3px solid #d4d4d4;color:#404040;white-space:pre-wrap"';

	const html = [
		`<p>${escapeHtml(formatMessage(messages.greeting, { parentName }))}</p>`,
		`<p>${formatMessage(htmlReplyTemplate, {
			replyName: escapeHtml(replyName),
			title: escapeHtml(title),
		})}</p>`,
		`<blockquote ${blockquote}>${escapeHtml(replyExcerpt)}</blockquote>`,
		`<p style="margin-bottom:4px;color:#737373;font-size:13px">${escapeHtml(messages.originalLabel)}</p>`,
		`<blockquote ${blockquote}>${escapeHtml(parentExcerpt)}</blockquote>`,
		`<p><a href="${escapeHtml(url)}">${escapeHtml(messages.viewLinkText)}</a></p>`,
		`<p style="margin-top:24px;color:#737373;font-size:12px">${escapeHtml(
			formatMessage(messages.footer, { siteName }),
		)}</p>`,
	].join("\n");

	return { to: recipient, subject, text, html };
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function safeSiteName(ctx: PluginContext, locale: CommentLocale): string {
	const name = typeof ctx.site?.name === "string" ? ctx.site.name.trim() : "";
	return name || COMMENT_REPLY_NOTIFY_MESSAGES[locale].defaultSiteName;
}

function errorMessage(error: unknown): string {
	return error instanceof Error ? error.message : String(error);
}

function oneLine(value: unknown, maxLength: number): string {
	if (typeof value !== "string") return "";
	return value.replace(CONTROL_CHARS_RE, " ").replace(WHITESPACE_RE, " ").trim().slice(0, maxLength);
}

function excerpt(value: unknown): string {
	if (typeof value !== "string") return "";
	const normalized = value.replace(/\r\n?/g, "\n").trim();
	if (normalized.length <= MAX_EXCERPT_LENGTH) return normalized;
	return `${normalized.slice(0, MAX_EXCERPT_LENGTH).trimEnd()}…`;
}

function quoteText(value: string): string {
	return value
		.split("\n")
		.map((line) => `> ${line}`)
		.join("\n");
}

function escapeHtml(value: string): string {
	return value
		.replaceAll("&", "&amp;")
		.replaceAll("<", "&lt;")
		.replaceAll(">", "&gt;")
		.replaceAll('"', "&quot;")
		.replaceAll("'", "&#39;");
}

function normalizeEmail(value: unknown): string | null {
	if (typeof value !== "string") return null;
	const trimmed = value.trim();
	if (trimmed.length < 3 || trimmed.length > 254) return null;
	return EMAIL_RE.test(trimmed) ? trimmed : null;
}
