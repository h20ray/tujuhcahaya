/**
 * 7C Bespoke Sitemap Generation Engine (with RSS re-export)
 *
 * Provides high-performance, W3C-valid indexed sitemaps with zero-GSC-loss
 * quality filtering, soft-delete guards, and _emdash_seo noindex compliance.
 */

import sqlite3 from "node:sqlite";
import duplicateRedirects from "../data/duplicate-redirects.json";
import { C7_PUBLISHED_ID_POST_FILTER, escape7cXml } from "./7c-feeds-rss";
import {
	C7_MIN_INDEXABLE_WORDS,
	C7_THIN_CONTENT_BYTE_CEILING,
	C7_THIN_CONTENT_SPACE_CEILING,
	evaluate7cPostIndexability,
	is7cSitemapEligibleCategory,
} from "./7c-seo-quality";

export { generate7cRssFeed } from "./7c-feeds-rss";

const DUPLICATE_SLUGS = new Set(Object.keys(duplicateRedirects));

function getDb(): sqlite3.DatabaseSync {
	return new sqlite3.DatabaseSync("data.db");
}

function toIsoSafe(value: string | null | undefined): string | null {
	if (!value) return null;
	const d = new Date(value);
	return isNaN(d.getTime()) ? null : d.toISOString();
}

function getRangeLastmod(db: sqlite3.DatabaseSync, offset: number, limit: number): string | null {
	const row = db.prepare(`
		SELECT MAX(COALESCE(updated_at, published_at)) AS lm
		FROM (
			SELECT p.updated_at, p.published_at
			FROM ec_posts p
			LEFT JOIN _emdash_seo s ON s.collection = 'posts' AND s.content_id = p.id
			WHERE ${C7_PUBLISHED_ID_POST_FILTER}
			ORDER BY p.published_at DESC
			LIMIT ? OFFSET ?
		);
	`).get(limit, offset) as { lm?: string | null } | undefined;
	return toIsoSafe(row?.lm);
}

/**
 * Generate Master Sitemap Index XML referencing chunked sub-sitemaps with real DB lastmod dates
 */
export function generate7cSitemapIndex(siteUrl: string = "https://www.tujuhcahaya.com"): string {
	const db = getDb();
	const base = siteUrl.replace(/\/$/, "");

	try {
		const latestPostRow = db.prepare(`
			SELECT MAX(COALESCE(p.updated_at, p.published_at)) AS lm
			FROM ec_posts p
			LEFT JOIN _emdash_seo s ON s.collection = 'posts' AND s.content_id = p.id
			WHERE ${C7_PUBLISHED_ID_POST_FILTER};
		`).get() as { lm?: string | null } | undefined;
		const latestPostIso = toIsoSafe(latestPostRow?.lm);

		const latestPageRow = db.prepare(`
			SELECT MAX(COALESCE(updated_at, published_at)) AS lm
			FROM ec_pages
			WHERE status = 'published' AND deleted_at IS NULL;
		`).get() as { lm?: string | null } | undefined;
		const latestPageIso = toIsoSafe(latestPageRow?.lm) || latestPostIso;

		const recentIso = getRangeLastmod(db, 0, 500) || latestPostIso;
		const chunk1Iso = getRangeLastmod(db, 500, 10000);
		const chunk2Iso = getRangeLastmod(db, 10500, 20000);

		const entries: Array<{ loc: string; lastmod: string | null }> = [
			{ loc: `${base}/sitemap-posts-recent.xml`, lastmod: recentIso },
			{ loc: `${base}/sitemap-pages.xml`, lastmod: latestPageIso },
			{ loc: `${base}/sitemap-taxonomies.xml`, lastmod: latestPostIso },
		];
		if (chunk1Iso) entries.push({ loc: `${base}/sitemap-posts-1.xml`, lastmod: chunk1Iso });
		if (chunk2Iso) entries.push({ loc: `${base}/sitemap-posts-2.xml`, lastmod: chunk2Iso });

		const sitemapsXml = entries
			.map((e) => {
				const lmTag = e.lastmod ? `\n    <lastmod>${e.lastmod}</lastmod>` : "";
				return `  <sitemap>\n    <loc>${escape7cXml(e.loc)}</loc>${lmTag}\n  </sitemap>`;
			})
			.join("\n");

		return `<?xml version="1.0" encoding="UTF-8"?>
<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${sitemapsXml}
</sitemapindex>`;
	} finally {
		db.close();
	}
}

/**
 * Generate Sitemap for Core Editorial & Static Pages
 */
export function generate7cPagesSitemap(siteUrl: string = "https://www.tujuhcahaya.com"): string {
	const db = getDb();
	const base = siteUrl.replace(/\/$/, "");

	try {
		const latestPostRow = db.prepare(`
			SELECT MAX(COALESCE(p.updated_at, p.published_at)) AS lm
			FROM ec_posts p
			LEFT JOIN _emdash_seo s ON s.collection = 'posts' AND s.content_id = p.id
			WHERE ${C7_PUBLISHED_ID_POST_FILTER};
		`).get() as { lm?: string | null } | undefined;
		const latestPostIso = toIsoSafe(latestPostRow?.lm);

		const staticRoutes: Array<{ path: string; lastmod: string | null }> = [
			{ path: "/", lastmod: latestPostIso },
			{ path: "/posts", lastmod: latestPostIso },
			{ path: "/live", lastmod: latestPostIso },
			{ path: "/kirim-tulisan", lastmod: null },
		];

		const pages = db.prepare(`
			SELECT p.slug, MAX(COALESCE(p.updated_at, p.published_at)) AS updated_at
			FROM ec_pages p
			LEFT JOIN _emdash_seo s ON s.collection = 'pages' AND s.content_id = p.id
			WHERE p.status = 'published'
			  AND p.deleted_at IS NULL
			  AND COALESCE(s.seo_no_index, 0) = 0
			  AND p.slug NOT IN ('shop', 'cart', 'checkout', 'my-account', 'tujuhcahaya', 'homepage', 'about', 'live')
			GROUP BY p.slug
			ORDER BY p.slug ASC;
		`).all() as Array<{ slug: string; updated_at: string | null }>;

		const urls = staticRoutes.map((r) => {
			const lmTag = r.lastmod ? `\n    <lastmod>${r.lastmod}</lastmod>` : "";
			return `  <url>\n    <loc>${escape7cXml(`${base}${r.path}`)}</loc>${lmTag}\n  </url>`;
		});

		for (const p of pages) {
			const lastmod = toIsoSafe(p.updated_at);
			const lmTag = lastmod ? `\n    <lastmod>${lastmod}</lastmod>` : "";
			urls.push(`  <url>\n    <loc>${escape7cXml(`${base}/${p.slug}`)}</loc>${lmTag}\n  </url>`);
		}

		return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls.join("\n")}
</urlset>`;
	} finally {
		db.close();
	}
}

/**
 * Generate Sitemap for Substantial Core Categories (excludes junk/tiny categories)
 */
export function generate7cTaxonomiesSitemap(siteUrl: string = "https://www.tujuhcahaya.com"): string {
	const db = getDb();
	const base = siteUrl.replace(/\/$/, "");

	try {
		const categories = db.prepare(`
			SELECT t.slug,
			       COUNT(DISTINCT p.id) AS post_count,
			       MAX(COALESCE(p.updated_at, p.published_at)) AS lastmod
			FROM taxonomies t
			JOIN content_taxonomies ct ON ct.taxonomy_id = t.id AND ct.collection = 'posts'
			JOIN ec_posts p ON p.id = ct.entry_id
			LEFT JOIN _emdash_seo s ON s.collection = 'posts' AND s.content_id = p.id
			WHERE t.name = 'category' AND t.locale = 'id' AND ${C7_PUBLISHED_ID_POST_FILTER}
			GROUP BY t.slug
			ORDER BY t.slug ASC;
		`).all() as Array<{ slug: string; post_count: number; lastmod: string | null }>;

		const urls = categories
			.filter((c) => is7cSitemapEligibleCategory(c.slug, c.post_count))
			.map((c) => {
				const lm = toIsoSafe(c.lastmod);
				const lmTag = lm ? `\n    <lastmod>${lm}</lastmod>` : "";
				return `  <url>\n    <loc>${escape7cXml(`${base}/category/${c.slug}`)}</loc>${lmTag}\n  </url>`;
			});

		return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls.join("\n")}
</urlset>`;
	} finally {
		db.close();
	}
}

/**
 * Generate Chunked Posts Sitemap with deterministic quality & image hygiene filtering.
 * Uses single-pass SQL byte+space projection so clearly long bodies bypass JSON transfer & parsing
 * (reduces 10k-row payload from ~108 MB to ~4.9 MB with 100% thin-post recall).
 */
export function generate7cPostsSitemap(
	siteUrl: string = "https://www.tujuhcahaya.com",
	offset: number = 0,
	limit: number = 10000
): string {
	const db = getDb();
	const base = siteUrl.replace(/\/$/, "");

	try {
		const posts = db.prepare(`
			SELECT p.slug, p.title,
			       CASE
			         WHEN p.content IS NULL OR LENGTH(p.content) = 0 THEN ''
			         WHEN LENGTH(p.content) <= ${C7_THIN_CONTENT_BYTE_CEILING}
			              AND (LENGTH(p.content) - LENGTH(REPLACE(p.content, ' ', ''))) < ${C7_THIN_CONTENT_SPACE_CEILING}
			           THEN p.content
			         ELSE NULL
			       END AS thin_candidate_content,
			       p.featured_image, p.published_at, p.updated_at
			FROM ec_posts p
			LEFT JOIN _emdash_seo s ON s.collection = 'posts' AND s.content_id = p.id
			WHERE ${C7_PUBLISHED_ID_POST_FILTER}
			ORDER BY p.published_at DESC
			LIMIT ? OFFSET ?;
		`).all(limit, offset) as Array<{
			slug: string;
			title: string | null;
			thin_candidate_content: string | null;
			featured_image: string | null;
			published_at: string;
			updated_at: string | null;
		}>;

		const urls = posts
			.filter(
				(p) =>
					!DUPLICATE_SLUGS.has(p.slug) &&
					evaluate7cPostIndexability({
						title: p.title,
						slug: p.slug,
						content: p.thin_candidate_content,
						wordCount:
							p.thin_candidate_content === null ? C7_MIN_INDEXABLE_WORDS : undefined,
						featuredImage: p.featured_image,
					}).sitemapEligible,
			)
			.map((p) => {
				const lastmod = toIsoSafe(p.updated_at) || toIsoSafe(p.published_at);
				const lmTag = lastmod ? `\n    <lastmod>${lastmod}</lastmod>` : "";
				return `  <url>\n    <loc>${escape7cXml(`${base}/${p.slug}`)}</loc>${lmTag}\n  </url>`;
			});

		return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls.join("\n")}
</urlset>`;
	} finally {
		db.close();
	}
}

/**
 * Generate Google News XML Sitemap for fresh quality news articles (last 48 hours)
 */
export function generate7cGoogleNewsSitemap(siteUrl: string = "https://www.tujuhcahaya.com"): string {
	const db = getDb();
	const base = siteUrl.replace(/\/$/, "");
	const cutoffIso = new Date(Date.now() - 48 * 60 * 60 * 1000).toISOString();

	try {
		const posts = db.prepare(`
			SELECT p.title, p.slug,
			       CASE
			         WHEN p.content IS NULL OR LENGTH(p.content) = 0 THEN ''
			         WHEN LENGTH(p.content) <= ${C7_THIN_CONTENT_BYTE_CEILING}
			              AND (LENGTH(p.content) - LENGTH(REPLACE(p.content, ' ', ''))) < ${C7_THIN_CONTENT_SPACE_CEILING}
			           THEN p.content
			         ELSE NULL
			       END AS thin_candidate_content,
			       p.featured_image, p.published_at
			FROM ec_posts p
			LEFT JOIN _emdash_seo s ON s.collection = 'posts' AND s.content_id = p.id
			WHERE ${C7_PUBLISHED_ID_POST_FILTER}
			  AND p.published_at >= ?
			ORDER BY p.published_at DESC
			LIMIT 1000;
		`).all(cutoffIso) as Array<{
			title: string;
			slug: string;
			thin_candidate_content: string | null;
			featured_image: string | null;
			published_at: string;
		}>;

		const itemsXml = posts
			.filter(
				(p) =>
					!DUPLICATE_SLUGS.has(p.slug) &&
					evaluate7cPostIndexability({
						title: p.title,
						slug: p.slug,
						content: p.thin_candidate_content,
						wordCount:
							p.thin_candidate_content === null ? C7_MIN_INDEXABLE_WORDS : undefined,
						featuredImage: p.featured_image,
					}).sitemapEligible,
			)
			.map((p) => {
				const postUrl = escape7cXml(`${base}/${p.slug}`);
				const pubDate = toIsoSafe(p.published_at) || cutoffIso;
				return `  <url>
    <loc>${postUrl}</loc>
    <news:news>
      <news:publication>
        <news:name>Tujuhcahaya</news:name>
        <news:language>id</news:language>
      </news:publication>
      <news:publication_date>${pubDate}</news:publication_date>
      <news:title>${escape7cXml(p.title)}</news:title>
    </news:news>
  </url>`;
			})
			.join("\n");

		return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"
        xmlns:news="http://www.google.com/schemas/sitemap-news/0.9">
${itemsXml}
</urlset>`;
	} finally {
		db.close();
	}
}
