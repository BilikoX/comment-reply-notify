/**
 * Shared i18n resources for the site's three comment plugins:
 *   - comment-images        (UI strings, injected into the page)
 *   - comment-reply-ui      (UI strings, injected into the page)
 *   - comment-reply-notify  (email subject / text / html)
 *
 * Locale resolution: the site is currently single-locale (zh-CN) but the
 * plugins follow `page.locale` (UI) or `ctx.site.locale` (email) so turning
 * on another locale later only needs a new dictionary entry. English is the
 * fallback for every locale we do not translate yet.
 */

export type CommentLocale = "en" | "zh";

export function resolveCommentLocale(locale: string | null | undefined): CommentLocale {
	const value = typeof locale === "string" ? locale.trim().toLowerCase() : "";
	return value === "zh" || value.startsWith("zh-") ? "zh" : "en";
}

/** Replace `{name}` placeholders in a message template. Unknown keys stay literal. */
export function formatMessage(
	template: string,
	values: Record<string, string | number | null | undefined>,
): string {
	return template.replace(/\{([A-Za-z0-9_]+)\}/g, (match, key: string) => {
		if (!Object.hasOwn(values, key)) return match;
		const value = values[key];
		return value === null || value === undefined ? "" : String(value);
	});
}

// ---------------------------------------------------------------------------
// comment-images
// ---------------------------------------------------------------------------

export const COMMENT_IMAGES_MESSAGES = {
	en: {
		addImage: "Add image",
		uploading: "Uploading…",
		uploadingStatus: "Uploading image…",
		uploadingAlt: "Uploading…",
		hint: "Up to 3 images, auto-compressed",
		onlyFormats: "Only JPG, PNG, GIF and WebP images are supported",
		maxImages: "Each comment can contain up to 3 images",
		previewLabel: "Attached images",
		removeImage: "Remove image",
		defaultAlt: "Comment image",
		placeholderRemoved: "Image uploaded, but its placeholder was removed",
		tooLong: "Comment is too long to add this image",
		inserted: "Image added",
		uploadingWait: "Images are still uploading. Please wait before posting.",
		cannotRead: "Could not read this image",
		noCanvas: "Your browser cannot process this image",
		compressFailed: "Could not compress the image. Please try another one.",
		tooLargeAfterCompress:
			"The image is still larger than 2 MB after compression. Please use a smaller image.",
		gifTooLarge: "The GIF is larger than 2 MB. Please use a smaller GIF.",
		networkError: "Network error. Image upload failed.",
		uploadFailed: "Image upload failed.",
		invalidUrl: "Invalid image URL.",
		errBAD_REQUEST: "Invalid image data.",
		errRATE_LIMITED: "Too many uploads. Please try again later.",
		errPAYLOAD_TOO_LARGE: "The image is larger than 2 MB.",
		errUNSUPPORTED_MEDIA_TYPE: "Only JPG, PNG, GIF and WebP images are supported.",
		errIMAGE_DIMENSIONS_TOO_LARGE: "The image dimensions are too large or the file is corrupted.",
		errMEDIA_UNAVAILABLE: "Image storage is temporarily unavailable.",
		errCSRF_REJECTED: "This upload request was rejected.",
		errGeneric: "Image upload failed.",
	},
	zh: {
		addImage: "添加图片",
		uploading: "正在上传…",
		uploadingStatus: "正在上传图片…",
		uploadingAlt: "上传中…",
		hint: "最多 3 张，自动压缩",
		onlyFormats: "仅支持 JPG、PNG、GIF、WebP 图片",
		maxImages: "每条评论最多 3 张图片",
		previewLabel: "已添加的图片",
		removeImage: "移除图片",
		defaultAlt: "评论图片",
		placeholderRemoved: "图片已上传，但占位符已被删除",
		tooLong: "评论内容过长，无法插入图片",
		inserted: "图片已添加",
		uploadingWait: "图片仍在上传，请稍候再提交",
		cannotRead: "无法读取这张图片",
		noCanvas: "浏览器无法处理图片",
		compressFailed: "图片压缩失败，请换一张图片",
		tooLargeAfterCompress: "图片压缩后仍超过 2 MB，请换一张更小的图片",
		gifTooLarge: "GIF 超过 2 MB，请换一张更小的图片",
		networkError: "网络异常，图片上传失败",
		uploadFailed: "图片上传失败",
		invalidUrl: "图片地址无效",
		errBAD_REQUEST: "图片数据无效。",
		errRATE_LIMITED: "上传过于频繁，请稍后再试。",
		errPAYLOAD_TOO_LARGE: "图片过大，请压缩到 2 MB 以内。",
		errUNSUPPORTED_MEDIA_TYPE: "仅支持 JPG、PNG、GIF、WebP 图片。",
		errIMAGE_DIMENSIONS_TOO_LARGE: "图片尺寸过大或文件损坏，请换一张图片。",
		errMEDIA_UNAVAILABLE: "图片存储暂不可用。",
		errCSRF_REJECTED: "上传请求被拒绝。",
		errGeneric: "图片上传失败。",
	},
} as const satisfies Record<CommentLocale, Record<string, string>>;

export type CommentImagesMessageKey = keyof typeof COMMENT_IMAGES_MESSAGES.en;

// ---------------------------------------------------------------------------
// comment-reply-ui
// ---------------------------------------------------------------------------

export const COMMENT_REPLY_UI_MESSAGES = {
	en: {
		reply: "Reply",
		replyingTo: "Replying to ",
		thisComment: "this comment",
		name: "Name",
		email: "Email",
		comment: "Comment",
		placeholder: "Write a reply…",
		postReply: "Post Reply",
		submitting: "Submitting…",
		cancel: "Cancel",
		submitFailed: "Failed to submit reply.",
		replyPosted: "Reply posted",
		replyPending: "Reply submitted for review",
		networkError: "Network error. Please try again.",
	},
	zh: {
		reply: "回复",
		replyingTo: "回复 ",
		thisComment: "这条评论",
		name: "昵称",
		email: "邮箱",
		comment: "评论",
		placeholder: "写下你的回复…",
		postReply: "发表回复",
		submitting: "提交中…",
		cancel: "取消",
		submitFailed: "回复提交失败。",
		replyPosted: "回复已发布",
		replyPending: "回复已提交，等待审核",
		networkError: "网络异常，请重试。",
	},
} as const satisfies Record<CommentLocale, Record<string, string>>;

export type CommentReplyUiMessageKey = keyof typeof COMMENT_REPLY_UI_MESSAGES.en;

// ---------------------------------------------------------------------------
// comment-reply-notify (email)
// ---------------------------------------------------------------------------

export const COMMENT_REPLY_NOTIFY_MESSAGES = {
	en: {
		subjectTitle: "New reply to your comment on {title}",
		subjectNoTitle: "New reply to your comment",
		replyLineTitle: "{replyName} replied to your comment on {title}:",
		replyLineNoTitle: "{replyName} replied to your comment:",
		htmlReplyLineTitle:
			"<strong>{replyName}</strong> replied to your comment on &ldquo;{title}&rdquo;:",
		htmlReplyLineNoTitle: "<strong>{replyName}</strong> replied to your comment:",
		greeting: "Hi {parentName},",
		originalLabel: "Your original comment:",
		viewText: "View the reply: {url}",
		viewLinkText: "View the reply",
		footer:
			"You are receiving this email because you commented on {siteName}. Your email address is not shown publicly.",
		defaultNameParent: "there",
		defaultNameReply: "Someone",
		defaultSiteName: "the site",
	},
	zh: {
		subjectTitle: "有人回复了你在《{title}》的评论",
		subjectNoTitle: "有人回复了你的评论",
		replyLineTitle: "{replyName} 回复了你在《{title}》的评论：",
		replyLineNoTitle: "{replyName} 回复了你的评论：",
		htmlReplyLineTitle: "<strong>{replyName}</strong> 回复了你在《{title}》的评论：",
		htmlReplyLineNoTitle: "<strong>{replyName}</strong> 回复了你的评论：",
		greeting: "你好，{parentName}：",
		originalLabel: "你的原评论：",
		viewText: "查看回复：{url}",
		viewLinkText: "查看回复",
		footer: "你收到这封邮件是因为你在 {siteName} 发表了评论。你的邮箱地址不会公开显示。",
		defaultNameParent: "朋友",
		defaultNameReply: "有人",
		defaultSiteName: "本站",
	},
} as const satisfies Record<CommentLocale, Record<string, string>>;

export type CommentReplyNotifyMessageKey = keyof typeof COMMENT_REPLY_NOTIFY_MESSAGES.en;
