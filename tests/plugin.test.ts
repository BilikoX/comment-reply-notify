import { afterEach, describe, expect, it } from "vitest";

import {
	createPluginRuntimeTestHost,
	type PluginRuntimeTestHost,
} from "@emdash-cms/plugin-test";

const SITE = { name: "Biliko's Lab", url: "https://biliko.net" };
const COLLECTION = "posts";

interface CapturedEmail {
	to: string;
	subject: string;
	text: string;
	html?: string;
	cc?: string[];
	replyTo?: string;
	source?: string;
}

interface SetupOptions {
	moderation?: "none" | "all" | "first_time";
	title?: string;
	slug?: string;
}

let host: PluginRuntimeTestHost | undefined;

afterEach(async () => {
	await host?.dispose();
	host = undefined;
});

/**
 * Fresh runtime with a routable `posts` collection, one published post, and
 * an admin account for moderation. The test host installs a capturing email
 * transport, so `inspect.email()` returns everything the plugin sends.
 */
async function setup(options: SetupOptions = {}) {
	const h = await createPluginRuntimeTestHost({ site: SITE });
	host = h;
	await h.fixtures.collection({
		slug: COLLECTION,
		label: "Posts",
		routable: true,
		commentsEnabled: true,
		commentsModeration: options.moderation ?? "none",
		commentsClosedAfterDays: 0,
		fields: [{ slug: "title", label: "Title", type: "string" }],
	});
	const content = await h.fixtures.content(COLLECTION, {
		slug: options.slug ?? "hello-world",
		data: { title: options.title ?? "Hello World" },
		status: "published",
		publishedAt: "2026-01-01T00:00:00.000Z",
	});
	const admin = await h.fixtures.user({
		email: "moderator@example.com",
		name: "Moderator",
		role: "admin",
	});
	return { host: h, contentId: content.id, admin };
}

interface SubmitInput {
	authorName: string;
	authorEmail: string;
	body: string;
	parentId?: string;
}

async function submit(h: PluginRuntimeTestHost, contentId: string, input: SubmitInput) {
	const response = await h.actions.comments.submit({
		collection: COLLECTION,
		contentId,
		...input,
	});
	const payload = (await response.json()) as {
		success?: boolean;
		data?: { id: string; status: string };
		error?: { message?: string };
	};
	if (response.status !== 201 || !payload.success || !payload.data) {
		throw new Error(`Comment submission failed (${response.status}): ${JSON.stringify(payload)}`);
	}
	await h.waitForDeferredTasks();
	return payload.data;
}

async function emails(h: PluginRuntimeTestHost): Promise<CapturedEmail[]> {
	return (await h.inspect.email()) as unknown as CapturedEmail[];
}

/** Hand-built hook payload for edge cases that the public form rejects. */
function commentRow(overrides: Record<string, unknown>) {
	const now = new Date().toISOString();
	return {
		collection: COLLECTION,
		contentId: "",
		parentId: null,
		authorName: "Someone",
		authorEmail: "someone@example.com",
		authorUserId: null,
		body: "A comment",
		status: "approved",
		moderationMetadata: null,
		createdAt: now,
		updatedAt: now,
		...overrides,
	};
}

describe("comment reply notifications", () => {
	it("emails the parent comment author when someone replies", async () => {
		const { host: h, contentId } = await setup();
		const parent = await submit(h, contentId, {
			authorName: "Alice",
			authorEmail: "alice@example.com",
			body: "Original comment\nwith two lines",
		});
		expect(parent.status).toBe("approved");
		expect(await emails(h)).toHaveLength(0);

		const reply = await submit(h, contentId, {
			authorName: "Biliko",
			authorEmail: "admin@biliko.net",
			body: "Thanks for reading!",
			parentId: parent.id,
		});
		expect(reply.status).toBe("approved");

		const sent = await emails(h);
		expect(sent).toHaveLength(1);
		const email = sent[0]!;
		const url = `https://biliko.net/posts/hello-world#comment-${reply.id}`;

		expect(email.to).toBe("alice@example.com");
		expect(email.subject).toBe('New reply to your comment on "Hello World"');
		expect(email.text).toContain("Hi Alice,");
		expect(email.text).toContain('Biliko replied to your comment on "Hello World":');
		expect(email.text).toContain("> Thanks for reading!");
		expect(email.text).toContain("Your original comment:");
		expect(email.text).toContain("> Original comment\n> with two lines");
		expect(email.text).toContain(`View the reply: ${url}`);
		expect(email.text).toContain("because you commented on Biliko's Lab");
		expect(email.html).toContain(`href="${url}"`);
		expect(email.html).toContain("Hi Alice,");
		expect(email.cc).toBeUndefined();
		expect(email.replyTo).toBeUndefined();

		// The recipient's address is used for delivery only.
		expect(email.text).not.toContain("alice@example.com");
		expect(email.html).not.toContain("alice@example.com");

		// A marker is recorded so the reply can never be emailed twice.
		expect(await h.inspect.kv.get(`reply-notified:${reply.id}`)).toMatchObject({ stage: "created" });
	});

	it("does not send anything for top-level comments", async () => {
		const { host: h, contentId } = await setup();
		await submit(h, contentId, {
			authorName: "Alice",
			authorEmail: "alice@example.com",
			body: "First!",
		});
		await submit(h, contentId, {
			authorName: "Bob",
			authorEmail: "bob@example.com",
			body: "Second!",
		});
		expect(await emails(h)).toHaveLength(0);
	});

	it("emails only after a pending reply is approved, and never twice", async () => {
		const { host: h, contentId, admin } = await setup({ moderation: "all" });

		const parent = await submit(h, contentId, {
			authorName: "Alice",
			authorEmail: "alice@example.com",
			body: "Parent comment",
		});
		expect(parent.status).toBe("pending");

		const reply = await submit(h, contentId, {
			authorName: "Bob",
			authorEmail: "bob@example.com",
			body: "Pending reply",
			parentId: parent.id,
		});
		expect(reply.status).toBe("pending");
		expect(await emails(h)).toHaveLength(0);

		// Approving the parent does not notify anyone: it is not a reply.
		await h.actions.comments.moderate(parent.id, "approved", admin);
		await h.waitForDeferredTasks();
		expect(await emails(h)).toHaveLength(0);

		// Approving the reply notifies the parent author. The moderation hook
		// carries no content payload, so this also proves the title/URL lookup.
		await h.actions.comments.moderate(reply.id, "approved", admin);
		await h.waitForDeferredTasks();
		let sent = await emails(h);
		expect(sent).toHaveLength(1);
		expect(sent[0]!.to).toBe("alice@example.com");
		expect(sent[0]!.subject).toBe('New reply to your comment on "Hello World"');
		expect(sent[0]!.text).toContain(`View the reply: https://biliko.net/posts/hello-world#comment-${reply.id}`);
		expect(await h.inspect.kv.get(`reply-notified:${reply.id}`)).toMatchObject({ stage: "approved" });

		// Marking it as spam and approving it again must not send a second email.
		await h.actions.comments.moderate(reply.id, "spam", admin);
		await h.waitForDeferredTasks();
		await h.actions.comments.moderate(reply.id, "approved", admin);
		await h.waitForDeferredTasks();
		sent = await emails(h);
		expect(sent).toHaveLength(1);
	});

	it("skips self-replies, comparing addresses case-insensitively", async () => {
		const { host: h, contentId } = await setup();
		const parent = await submit(h, contentId, {
			authorName: "Alice",
			authorEmail: "alice@example.com",
			body: "Mine",
		});
		await submit(h, contentId, {
			authorName: "Alice again",
			authorEmail: "ALICE@Example.com",
			body: "Replying to myself",
			parentId: parent.id,
		});
		expect(await emails(h)).toHaveLength(0);
	});

	it("does not notify members of a thread whose parent is still pending", async () => {
		const { host: h, contentId, admin } = await setup({ moderation: "all" });
		const parent = await submit(h, contentId, {
			authorName: "Alice",
			authorEmail: "alice@example.com",
			body: "Parent comment",
		});
		const reply = await submit(h, contentId, {
			authorName: "Bob",
			authorEmail: "bob@example.com",
			body: "Pending reply",
			parentId: parent.id,
		});

		await h.actions.comments.moderate(reply.id, "approved", admin);
		await h.waitForDeferredTasks();
		expect(await emails(h)).toHaveLength(0);

		// Approving the parent later does not retroactively email for the reply.
		await h.actions.comments.moderate(parent.id, "approved", admin);
		await h.waitForDeferredTasks();
		expect(await emails(h)).toHaveLength(0);
	});

	it("escapes HTML in the HTML part and strips control characters from the subject", async () => {
		const { host: h, contentId } = await setup({
			title: 'Hello <World> & "Friends"\r\nBcc: evil@example.com',
		});
		const parent = await submit(h, contentId, {
			authorName: "Alice <b>",
			authorEmail: "alice@example.com",
			body: "Original",
		});
		const reply = await submit(h, contentId, {
			authorName: "Biliko <script>alert(1)</script>",
			authorEmail: "admin@biliko.net",
			body: 'Nice "post" & <b>thanks</b>\nsecond line',
			parentId: parent.id,
		});

		const sent = await emails(h);
		expect(sent).toHaveLength(1);
		const email = sent[0]!;

		expect(email.subject).not.toMatch(/[\r\n]/);
		expect(email.subject).toBe(
			'New reply to your comment on "Hello <World> & "Friends" Bcc: evil@example.com"',
		);

		// Plain-text part keeps the text as written.
		expect(email.text).toContain("Hi Alice <b>,");
		expect(email.text).toContain(
			'Biliko <script>alert(1)</script> replied to your comment on "Hello <World> & "Friends" Bcc: evil@example.com":',
		);
		expect(email.text).toContain("> Nice \"post\" & <b>thanks</b>\n> second line");

		// HTML part escapes names, comment text, and the title.
		const html = email.html ?? "";
		expect(html).not.toContain("<script>");
		expect(html).not.toContain("<b>thanks</b>");
		expect(html).toContain("Hi Alice &lt;b&gt;,");
		expect(html).toContain("Biliko &lt;script&gt;alert(1)&lt;/script&gt;");
		expect(html).toContain("Nice &quot;post&quot; &amp; &lt;b&gt;thanks&lt;/b&gt;");
		expect(html).toContain("Hello &lt;World&gt; &amp; &quot;Friends&quot; Bcc: evil@example.com");
		expect(html).toContain(`href="https://biliko.net/posts/hello-world#comment-${reply.id}"`);
	});

	it("truncates long comments and uses neutral names for blank authors", async () => {
		const { host: h, contentId } = await setup();
		const parent = await h.fixtures.comment({
			collection: COLLECTION,
			contentId,
			authorName: "   ",
			authorEmail: "alice@example.com",
			body: "a".repeat(900),
			status: "approved",
		});
		const replyId = "long-reply-0000000000000001";
		await h.transport.invokeHook("comment:afterCreate", {
			comment: commentRow({
				id: replyId,
				contentId,
				parentId: parent.id,
				authorName: " ",
				authorEmail: "bob@example.com",
				body: "b".repeat(700),
			}),
			metadata: {},
			content: { id: contentId, collection: COLLECTION, slug: "hello-world", title: "Hello World" },
		});

		const sent = await emails(h);
		expect(sent).toHaveLength(1);
		const email = sent[0]!;
		expect(email.text).toContain("Hi there,\n");
		expect(email.text).toContain('Someone replied to your comment on "Hello World":');
		expect(email.text).toContain(`> ${"b".repeat(500)}…`);
		expect(email.text).not.toContain("b".repeat(501));
		expect(email.text).not.toContain("a".repeat(501));
		expect(email.html).not.toContain("b".repeat(501));
	});

	it("falls back to a plain collection URL when the post has no public URL", async () => {
		const { host: h } = await setup();
		const draft = await h.fixtures.content(COLLECTION, {
			slug: "work-in-progress",
			data: { title: "Draft Post" },
			status: "draft",
			publishedAt: null,
		});
		const parent = await h.fixtures.comment({
			collection: COLLECTION,
			contentId: draft.id,
			authorName: "Alice",
			authorEmail: "alice@example.com",
			body: "Parent on draft",
			status: "approved",
		});
		const replyId = "draft-reply-0000000000000001";
		await h.transport.invokeHook("comment:afterCreate", {
			comment: commentRow({
				id: replyId,
				contentId: draft.id,
				parentId: parent.id,
				authorName: "Bob",
				authorEmail: "bob@example.com",
				body: "Reply on draft",
			}),
			metadata: {},
			content: { id: draft.id, collection: COLLECTION, slug: "work-in-progress", title: "Draft Post" },
		});

		const sent = await emails(h);
		expect(sent).toHaveLength(1);
		expect(sent[0]!.subject).toBe('New reply to your comment on "Draft Post"');
		expect(sent[0]!.text).toContain(
			`View the reply: https://biliko.net/posts/work-in-progress#comment-${replyId}`,
		);
	});

	it("still works when the content entry is gone", async () => {
		const { host: h } = await setup();
		const parent = await h.fixtures.comment({
			collection: COLLECTION,
			contentId: "missing-content",
			authorName: "Alice",
			authorEmail: "alice@example.com",
			body: "Parent",
			status: "approved",
		});
		const replyId = "orphan-reply-0000000000000001";
		await h.transport.invokeHook("comment:afterCreate", {
			comment: commentRow({
				id: replyId,
				contentId: "missing-content",
				parentId: parent.id,
				authorName: "Bob",
				authorEmail: "bob@example.com",
				body: "Reply",
			}),
			metadata: {},
			content: { id: "missing-content", collection: COLLECTION },
		});

		const sent = await emails(h);
		expect(sent).toHaveLength(1);
		expect(sent[0]!.to).toBe("alice@example.com");
		expect(sent[0]!.subject).toBe("New reply to your comment");
		expect(sent[0]!.text).toContain(`View the reply: https://biliko.net/#comment-${replyId}`);
	});

	it("skips parents with invalid addresses and missing parent comments", async () => {
		const { host: h, contentId } = await setup();
		const invalid = [
			"not-an-email",
			"bad@example.com\r\nBcc: evil@example.com",
			"",
			"a@b",
		];
		let n = 0;
		for (const address of invalid) {
			const parent = await h.fixtures.comment({
				collection: COLLECTION,
				contentId,
				authorName: "Bad Address",
				authorEmail: address,
				body: "Parent",
				status: "approved",
			});
			await h.transport.invokeHook("comment:afterCreate", {
				comment: commentRow({
					id: `invalid-parent-reply-${n++}`,
					contentId,
					parentId: parent.id,
					authorEmail: "bob@example.com",
				}),
				metadata: {},
				content: { id: contentId, collection: COLLECTION, slug: "hello-world", title: "Hello World" },
			});
		}

		await h.transport.invokeHook("comment:afterCreate", {
			comment: commentRow({
				id: "missing-parent-reply",
				contentId,
				parentId: "no-such-comment",
				authorEmail: "bob@example.com",
			}),
			metadata: {},
			content: { id: contentId, collection: COLLECTION, slug: "hello-world", title: "Hello World" },
		});

		expect(await emails(h)).toHaveLength(0);
	});

	it("does not send twice when the create hook fires again for the same reply", async () => {
		const { host: h, contentId } = await setup();
		const parent = await h.fixtures.comment({
			collection: COLLECTION,
			contentId,
			authorName: "Alice",
			authorEmail: "alice@example.com",
			body: "Parent",
			status: "approved",
		});
		const event = {
			comment: commentRow({
				id: "dup-reply-0000000000000001",
				contentId,
				parentId: parent.id,
				authorName: "Bob",
				authorEmail: "bob@example.com",
				body: "Reply",
			}),
			metadata: {},
			content: { id: contentId, collection: COLLECTION, slug: "hello-world", title: "Hello World" },
		};
		await h.transport.invokeHook("comment:afterCreate", event);
		await h.transport.invokeHook("comment:afterCreate", event);

		expect(await emails(h)).toHaveLength(1);
	});
});
