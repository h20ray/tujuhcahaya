/**
 * 7C CMS Post Queries
 */

import { getEmDashCollection, getEmDashEntry, getTermsForEntries, decodeSlug } from "emdash";
import duplicateRedirects from "../data/duplicate-redirects.json";
import type { Locale } from "../i18n/utils";
import type { C7PostEntry, C7AuthorPost, Get7cPostsOptions } from "./7c-cms-types";
import { is7cAutopilotHexPost, is7cCorruptedTitle } from "./7c-seo-quality";

const DUPLICATE_SLUGS = new Set(Object.keys(duplicateRedirects));

function is7cCleanRecommendation(post: C7PostEntry, postSlug: string): boolean {
	if (!postSlug || DUPLICATE_SLUGS.has(postSlug)) return false;
	if (is7cCorruptedTitle(post.data?.title)) return false;
	if (is7cAutopilotHexPost(postSlug, post.data?.featured_image)) return false;
	return true;
}

/**
 * Fetch published posts sorted by publication date descending with optional locale filtering
 */
export async function get7cPublishedPosts(options: Get7cPostsOptions = {}) {
	const { limit = 10, offset = 0, orderBy = { published_at: "desc" }, locale } = options;

	const queryArgs: Parameters<typeof getEmDashCollection>[1] = {
		limit,
		offset,
		orderBy,
	};

	if (locale) {
		queryArgs.locale = locale;
	}

	let result = await getEmDashCollection("posts", queryArgs);

	// If no posts found for the requested locale, gracefully fallback to default posts (locale 'id')
	if (result.entries.length === 0 && locale && locale !== "id") {
		const fallbackResult = await getEmDashCollection("posts", {
			...queryArgs,
			locale: undefined,
		});
		if (fallbackResult.entries.length > 0) {
			result = fallbackResult;
		}
	}

	return {
		posts: result.entries as unknown as C7PostEntry[],
		cacheHint: result.cacheHint,
	};
}

/**
 * Retrieve a post or static page by slug (WordPress /%postname%/ canonical fallback)
 */
export async function get7cEntryBySlug(rawSlug: string | undefined, locale?: Locale) {
	const slug = decodeSlug(rawSlug);

	if (!slug) {
		return { entry: null, isPost: false, cacheHint: null };
	}

	// 1. Try querying the posts collection first (matches canonical WP URLs)
	let isPost = true;
	let { entry, cacheHint } = await getEmDashEntry("posts", slug);

	// If entry has locale mismatch, check if alternative exists or respect locale
	if (entry && locale) {
		const postData = entry.data as unknown as Record<string, unknown>;
		if (postData?.locale && postData.locale !== locale) {
			// Locale-specific entry matching
		}
	}

	// 2. Fallback to static pages collection (e.g. /about-us, /redaksi)
	if (!entry) {
		isPost = false;
		const pageResult = await getEmDashEntry("pages", slug);
		entry = pageResult.entry;
		cacheHint = pageResult.cacheHint;
	}

	return {
		entry,
		isPost,
		cacheHint,
		slug,
	};
}

/**
 * Fetch top recent posts for the editorial sidebar ranked list
 */
export async function get7cSidebarPosts(currentSlug?: string, limit: number = 5, locale?: Locale) {
	const queryArgs: Parameters<typeof getEmDashCollection>[1] = {
		orderBy: { published_at: "desc" },
		limit: limit + 8,
	};
	if (locale) {
		queryArgs.locale = locale;
	}

	let result = await getEmDashCollection("posts", queryArgs);
	if (result.entries.length < limit && locale && locale !== "id") {
		const fallbackResult = await getEmDashCollection("posts", {
			...queryArgs,
			locale: undefined,
		});
		if (fallbackResult.entries.length > result.entries.length) {
			result = fallbackResult;
		}
	}

	const posts = (result.entries as unknown as C7PostEntry[])
		.filter((post) => {
			const postSlug = post.data.slug || post.id;
			return postSlug !== currentSlug && is7cCleanRecommendation(post, postSlug);
		})
		.slice(0, limit);

	return {
		posts,
		cacheHint: result.cacheHint,
	};
}

/**
 * Fetch related posts prioritizing same-category canonical articles (excluding duplicates & spam),
 * with multi-category, locale-fallback, and recent-post backfill so articles reliably show rich internal links.
 */
export async function get7cRelatedPosts(
	categorySlug?: string | string[],
	currentSlug?: string,
	limit: number = 6,
	locale?: Locale,
) {
	const entries: C7PostEntry[] = [];
	const seenSlugs = new Set<string>(currentSlug ? [currentSlug] : []);
	let cacheHint: Awaited<ReturnType<typeof getEmDashCollection>>["cacheHint"] | null = null;

	const appendUnique = (items: C7PostEntry[]) => {
		for (const post of items) {
			const postSlug = post.data?.slug || post.id;
			if (!postSlug || seenSlugs.has(postSlug) || !is7cCleanRecommendation(post, postSlug)) continue;
			seenSlugs.add(postSlug);
			entries.push(post);
			if (entries.length >= limit) break;
		}
	};

	const categoryList = (Array.isArray(categorySlug) ? categorySlug : categorySlug ? [categorySlug] : [])
		.map((s) => s.trim())
		.filter(Boolean);

	const localesToTry: Array<Locale | undefined> =
		locale && locale !== "id" ? [locale, undefined] : [locale];

	// 1. Primary & secondary category matches (prioritizing same-category topical relevance)
	for (const tryLocale of localesToTry) {
		for (const cat of categoryList) {
			if (entries.length >= limit) break;
			const catResult = await getEmDashCollection("posts", {
				where: { category: cat },
				orderBy: { published_at: "desc" },
				limit: limit + 6,
				locale: tryLocale,
			});
			if (!cacheHint) cacheHint = catResult.cacheHint;
			appendUnique(catResult.entries as unknown as C7PostEntry[]);
		}
		if (entries.length >= limit) break;
	}

	// 2. Fallback to recent canonical posts if not enough same-category posts exist
	if (entries.length < limit) {
		for (const tryLocale of localesToTry) {
			if (entries.length >= limit) break;
			const fallbackResult = await getEmDashCollection("posts", {
				orderBy: { published_at: "desc" },
				limit: limit + 8,
				locale: tryLocale,
			});
			if (!cacheHint) cacheHint = fallbackResult.cacheHint;
			appendUnique(fallbackResult.entries as unknown as C7PostEntry[]);
		}
	}

	const finalPosts = entries.slice(0, limit);

	// Hydrate category terms in one batched query if any related post is missing embedded terms
	const missingTermsIds = finalPosts
		.filter((p) => !p.data?.terms?.category || p.data.terms.category.length === 0)
		.map((p) => p.data?.id || p.id)
		.filter(Boolean);

	if (missingTermsIds.length > 0) {
		try {
			const catsByEntry = await getTermsForEntries("posts", missingTermsIds, "category");
			for (const post of finalPosts) {
				if (post.data?.terms?.category && post.data.terms.category.length > 0) continue;
				const hydrated = catsByEntry.get(post.data?.id || post.id);
				if (hydrated && hydrated.length > 0) {
					post.data.terms = {
						...(post.data.terms ?? {}),
						category: hydrated.map((c) => ({ label: c.label, slug: c.slug })),
					};
				}
			}
		} catch {
			// Non-fatal: UI falls back gracefully to default pillar label/slug
		}
	}

	return {
		posts: finalPosts,
		cacheHint,
	};
}

/**
 * Fetch paginated articles by author slug
 */
export async function get7cPostsByAuthor(
	authorSlug: string,
	page: number = 1,
	limit: number = 25,
	locale: Locale = "id"
) {
	const sqlite3 = await import("node:sqlite");
	const db = new sqlite3.DatabaseSync("data.db");

	try {
		const byline = db
			.prepare("SELECT * FROM _emdash_bylines WHERE slug = ? AND locale = ? LIMIT 1")
			.get(authorSlug, locale) as { translation_group?: string } | undefined;

		if (!byline || typeof byline.translation_group !== "string") {
			const { resolve7cAuthor } = await import("./7c-cms-authors");
			return {
				byline: null,
				author: resolve7cAuthor({ slug: authorSlug }, locale),
				posts: [] as C7AuthorPost[],
				total: 0,
				page,
				totalPages: 0,
				hasMore: false,
			};
		}

		const offset = Math.max(0, (page - 1) * limit);
		const countRow = db
			.prepare(
				"SELECT count(DISTINCT p.id) as total FROM ec_posts p WHERE p.primary_byline_id = ? AND p.status = 'published' AND p.deleted_at IS NULL",
			)
			.get(byline.translation_group) as { total: number };

		const total = countRow?.total || 0;
		const totalPages = Math.ceil(total / limit);

		const posts = db
			.prepare(
				`
				SELECT p.id, p.slug, p.title, p.excerpt, p.published_at, p.featured_image,
				       t.label as category_label, t.slug as category_slug
				FROM ec_posts p
				JOIN _emdash_bylines b ON p.primary_byline_id = b.translation_group AND b.locale = ?
				LEFT JOIN content_taxonomies ct ON p.id = ct.entry_id AND ct.collection = 'posts'
				LEFT JOIN taxonomies t ON ct.taxonomy_id = t.id AND t.name = 'category'
				WHERE b.slug = ? AND p.status = 'published' AND p.deleted_at IS NULL
				GROUP BY p.id
				ORDER BY p.published_at DESC
				LIMIT ? OFFSET ?;
			`,
			)
			.all(locale, authorSlug, limit, offset) as unknown as C7AuthorPost[];

		const { resolve7cAuthor } = await import("./7c-cms-authors");
		const author = resolve7cAuthor(byline, locale);

		return {
			byline,
			author,
			posts,
			total,
			page,
			totalPages,
			hasMore: offset + posts.length < total,
		};
	} finally {
		db.close();
	}
}
