/**
 * 7C Archive Quality Hygiene & Zero-GSC-Loss Indexability Guardrails
 *
 * Pure deterministic rules verified against 17,554 live posts and 50-day GSC history:
 * - Rule A (noindex + sitemap exclude): thin/stub posts (< 300 words)
 * - Rule B (noindex + sitemap exclude): corrupted LLM prompt-leak / raw-HTML / "SAFETY" titles
 * - Rule C (noindex + sitemap exclude): hex-suffix autopilot_v2 spam posts
 * - Rule D (sitemap exclude only): missing or broken-MIME featured images
 * - Taxonomy hygiene: drop junk/tiny categories from sitemap-taxonomies.xml & noindex junk hubs
 */

export const C7_MIN_INDEXABLE_WORDS = 300;
export const C7_THIN_CONTENT_BYTE_CEILING = 16384;
export const C7_THIN_CONTENT_SPACE_CEILING = 600;
export const C7_SITEMAP_MIN_CATEGORY_POSTS = 20;

export const C7_NOINDEX_CATEGORIES = new Set([
	"uncategorized",
	"advertorial",
	"keuangan",
	"kuliner",
	"editorial",
	"general",
	"updates",
]);

const CORRUPTED_TITLE_PATTERN =
	/(?:<\/?(?:p|strong|em|ul|ol|li|div|h[1-6]|br)\b|^safety$|^\s*berikut\b|rewritten_titles|here are the best|seo-friendly titles|final answer:|option\s+1\s*\(|\r?\n)/i;

const CORRUPTED_IMAGE_MIME_PATTERN = /(?:\.svg\+xml|;charset=)/i;

/**
 * Detect corrupted LLM prompt-leak, raw HTML tag, newline, or "SAFETY" refusal titles.
 */
export function is7cCorruptedTitle(title: string | null | undefined): boolean {
	if (!title || typeof title !== "string") return true;
	const trimmed = title.trim();
	if (!trimmed) return true;
	return CORRUPTED_TITLE_PATTERN.test(trimmed);
}

/**
 * Extract a plain image URL string from either a raw JSON string, object, or plain URL.
 */
export function extract7cImageUrl(featuredImageRaw: unknown): string {
	if (!featuredImageRaw) return "";
	if (typeof featuredImageRaw === "string") {
		const trimmed = featuredImageRaw.trim();
		if (!trimmed) return "";
		if (trimmed.startsWith("{") || trimmed.startsWith('"')) {
			try {
				return extract7cImageUrl(JSON.parse(trimmed));
			} catch {
				return trimmed;
			}
		}
		return trimmed;
	}
	if (typeof featuredImageRaw === "object" && featuredImageRaw !== null) {
		const obj = featuredImageRaw as { url?: unknown; src?: unknown };
		if (typeof obj.url === "string" && obj.url.trim()) return obj.url.trim();
		if (typeof obj.src === "string" && obj.src.trim()) return obj.src.trim();
	}
	return "";
}

/**
 * Detect missing or broken-MIME (.svg+xml / ;charset=UTF-8 served as application/octet-stream) images.
 */
export function is7cMissingOrBrokenImage(featuredImageRaw: unknown): boolean {
	const url = extract7cImageUrl(featuredImageRaw);
	if (!url) return true;
	if (!/^https?:\/\//i.test(url) && !url.startsWith("/")) return true;
	return CORRUPTED_IMAGE_MIME_PATTERN.test(url);
}

/**
 * Detect autopilot_v2 hex-suffix spam posts without false-positiving normal words
 * (e.g. "-decade", "-facade") or normal years ("-2026").
 */
export function is7cAutopilotHexPost(
	slug: string | null | undefined,
	featuredImageRaw?: unknown,
): boolean {
	const imgUrl = extract7cImageUrl(featuredImageRaw);
	if (imgUrl && /\/uploads\/autopilot\//i.test(imgUrl)) {
		return true;
	}
	if (!slug || typeof slug !== "string") return false;
	const match = slug.trim().toLowerCase().match(/-([0-9a-f]{8})$/);
	if (!match) return false;
	const suffix = match[1];
	const hasDigit = /\d/.test(suffix);
	const hasHexLetter = /[a-f]/.test(suffix);
	if (hasDigit && hasHexLetter) return true;
	// Pure 8-digit hash (excluding YYYYMMDD dates starting with 19xx or 20xx)
	if (/^\d{8}$/.test(suffix) && !/^(?:19|20)\d{6}$/.test(suffix)) {
		return true;
	}
	return false;
}

/**
 * Accurately count words from either raw SQLite Portable Text JSON string or parsed block array.
 */
export function count7cRawPortableTextWords(rawContent: unknown): number {
	if (!rawContent) return 0;
	let parsed: unknown = rawContent;
	if (typeof rawContent === "string") {
		const trimmed = rawContent.trim();
		if (!trimmed) return 0;
		if (trimmed.startsWith("[") || trimmed.startsWith("{")) {
			try {
				parsed = JSON.parse(trimmed);
			} catch {
				return trimmed.split(/\s+/).filter(Boolean).length;
			}
		} else {
			return trimmed.split(/\s+/).filter(Boolean).length;
		}
	}

	if (Array.isArray(parsed)) {
		let words = 0;
		for (const block of parsed) {
			if (!block || typeof block !== "object") continue;
			const b = block as { children?: unknown[]; html?: unknown };
			if (Array.isArray(b.children)) {
				for (const child of b.children) {
					if (child && typeof child === "object" && typeof (child as { text?: unknown }).text === "string") {
						const t = ((child as { text: string }).text || "").trim();
						if (t) words += t.split(/\s+/).length;
					}
				}
			} else if (typeof b.html === "string") {
				const stripped = b.html.replace(/<[^>]+>/g, " ").trim();
				if (stripped) words += stripped.split(/\s+/).length;
			}
		}
		return words;
	}

	return 0;
}

export interface C7PostQualityDecision {
	indexable: boolean;
	sitemapEligible: boolean;
	reason?: "thin_content" | "corrupted_title" | "autopilot_hex_spam" | "missing_or_broken_image";
}

/**
 * Evaluate deterministic indexability and sitemap eligibility for a published post.
 */
export function evaluate7cPostIndexability(input: {
	title?: string | null;
	slug?: string | null;
	content?: unknown;
	wordCount?: number;
	featuredImage?: unknown;
}): C7PostQualityDecision {
	const words =
		typeof input.wordCount === "number"
			? input.wordCount
			: count7cRawPortableTextWords(input.content);

	if (words < C7_MIN_INDEXABLE_WORDS) {
		return { indexable: false, sitemapEligible: false, reason: "thin_content" };
	}
	if (is7cCorruptedTitle(input.title)) {
		return { indexable: false, sitemapEligible: false, reason: "corrupted_title" };
	}
	if (is7cAutopilotHexPost(input.slug, input.featuredImage)) {
		return { indexable: false, sitemapEligible: false, reason: "autopilot_hex_spam" };
	}
	if (is7cMissingOrBrokenImage(input.featuredImage)) {
		return { indexable: true, sitemapEligible: false, reason: "missing_or_broken_image" };
	}
	return { indexable: true, sitemapEligible: true };
}

/**
 * Whether a category archive page should emit `noindex, follow`.
 */
export function is7cNoindexCategory(slug: string | null | undefined): boolean {
	if (!slug) return true;
	return C7_NOINDEX_CATEGORIES.has(slug.trim().toLowerCase());
}

/**
 * Whether a category archive belongs in sitemap-taxonomies.xml.
 */
export function is7cSitemapEligibleCategory(
	slug: string | null | undefined,
	postCount: number,
): boolean {
	if (!slug || is7cNoindexCategory(slug)) return false;
	return postCount >= C7_SITEMAP_MIN_CATEGORY_POSTS;
}
