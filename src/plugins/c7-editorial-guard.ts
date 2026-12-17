import { fileURLToPath } from "node:url";
import { definePlugin } from "emdash";
import { validate7cEditorial } from "../lib/7c-editorial-guard.js";

const currentFilePath = fileURLToPath(new URL(import.meta.url)).replace(/\\/g, "/");

/** How many recent posts to compare a featured image against (the guard keeps those from the last 30 days). */
const RECENT_POSTS_SCANNED = 200;

type ContentReader = {
	list(
		collection: string,
		options?: { limit?: number; orderBy?: Record<string, "asc" | "desc"> },
	): Promise<{ items: Array<{ id: string; slug: string | null; publishedAt: string | null; data: Record<string, unknown> }> }>;
};

/** The featured image field holds either a URL or a media object with url/src. */
function featuredImageUrlOf(value: unknown): string | null {
	if (typeof value === "string") return value.trim() || null;
	if (value && typeof value === "object") {
		const { url, src } = value as { url?: unknown; src?: unknown };
		const found = typeof url === "string" ? url : typeof src === "string" ? src : "";
		return found.trim() || null;
	}
	return null;
}

/** Featured images of the most recent posts, except the one being saved. Empty when content access is unavailable. */
async function recentFeaturedImagesFor(content: unknown, currentId?: string) {
	const reader = content as ContentReader | undefined;
	if (!reader?.list) return [];
	try {
		const { items } = await reader.list("posts", { limit: RECENT_POSTS_SCANNED, orderBy: { published_at: "desc" } });
		return items
			.filter((item) => item.id !== currentId)
			.map((item) => ({
				url: featuredImageUrlOf(item.data.featured_image) ?? "",
				publishedAt: item.publishedAt,
				slug: item.slug ?? undefined,
			}))
			.filter((entry) => entry.url);
	} catch {
		return [];
	}
}

/**
 * 7C Bespoke Editorial Guard Plugin for EmDash
 *
 * Hooks into content lifecycle events to enforce 7C editorial voice standards,
 * detect AI slop clichés, block cheap emojis, and encourage natural Indonesian tech terminology.
 */
export function createPlugin(_options: Record<string, unknown> = {}) {
	return definePlugin({
		id: "c7-editorial-guard",
		version: "1.0.0",
		capabilities: ["content:read", "content:write"],
		hooks: {
			"content:beforeSave": async (event, ctx) => {
				const content = event.content as Record<string, unknown>;
				const title = typeof content.title === "string" ? content.title : "";
				const rawContent = content.content ? JSON.stringify(content.content) : "";
				const excerpt = typeof content.excerpt === "string" ? content.excerpt : "";
				const featuredImageUrl = featuredImageUrlOf(content.featured_image);
				const recentFeaturedImages =
					featuredImageUrl && event.collection === "posts"
						? await recentFeaturedImagesFor(ctx.content, event.id)
						: undefined;

				const result = validate7cEditorial(title, rawContent, excerpt, [], {
					featuredImageUrl,
					recentFeaturedImages,
					currentSlug: typeof content.slug === "string" ? content.slug : undefined,
				});

				if (!result.valid) {
					ctx.log.warn(`[7C Editorial Guard] Violations found in "${title}":`, {
						score: result.score,
						errors: result.errors,
						warnings: result.warnings,
					});
				} else if (result.warnings.length > 0 || result.suggestions.length > 0) {
					ctx.log.info(`[7C Editorial Guard] Editorial recommendations for "${title}":`, {
						suggestions: result.suggestions,
					});
				}

				return event.content;
			},
		},
	});
}

/**
 * EmDash Plugin Descriptor Factory
 */
export function c7EditorialGuard(options: Record<string, unknown> = {}) {
	return {
		id: "c7-editorial-guard",
		version: "1.0.0",
		entrypoint: currentFilePath,
		options,
	};
}

export default createPlugin;
