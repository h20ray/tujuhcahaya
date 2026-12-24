/**
 * 7C Bespoke RSS & Sitemap Generation Engine
 *
 * Provides high-performance, W3C-valid XML feeds and indexed sitemaps
 * for 16,745 articles, taxonomies, and static editorial pages.
 */

import sqlite3 from "node:sqlite";
import duplicateRedirects from "../data/duplicate-redirects.json";
import { c7PortableToHtml } from "./7c-portable-html";

const DUPLICATE_SLUGS = new Set(Object.keys(duplicateRedirects));

function escapeXml(unsafe: string | null | undefined): string {
	if (!unsafe) return "";
	return unsafe
		.replace(/&/g, "&amp;")
		.replace(/</g, "&lt;")
		.replace(/>/g, "&gt;")
		.replace(/"/g, "&quot;")
		.replace(/'/g, "&apos;");
}

function getDb(): sqlite3.DatabaseSync {
	return new sqlite3.DatabaseSync("data.db");
}

function rssImage(raw: string | null): { url: string; type: string } | null {
	let url = "";
	try {
		const img = raw ? JSON.parse(raw) : null;
		url = (typeof img === "string" ? img : img?.url || img?.src) || "";
	} catch {
		url = raw || "";
	}
	if (!/^https?:\/\//.test(url)) return null;
	const ext = url.split("?")[0].split(".").pop()?.toLowerCase();
	const type = ext === "png" ? "image/png" : ext === "webp" ? "image/webp" : ext === "gif" ? "image/gif" : "image/jpeg";
	return { url, type };
}

/**
 * Generate standard RSS 2.0 feed for the latest 50 articles
 */
export function generate7cRssFeed(siteUrl: string = "https://www.tujuhcahaya.com"): string {
	const db = getDb();
	const base = siteUrl.replace(/\/$/, "");

	try {
		const posts = db.prepare(`
			SELECT p.title, p.slug, p.excerpt, p.published_at, p.updated_at,
			       p.featured_image, p.content,
			       b.display_name as author_name,
			       (SELECT GROUP_CONCAT(t.label, '|') FROM content_taxonomies ct
			         JOIN taxonomies t ON t.id = ct.taxonomy_id AND t.name = 'category'
			        WHERE ct.entry_id = p.id AND ct.collection = 'posts') AS categories
			FROM ec_posts p
			LEFT JOIN _emdash_bylines b ON p.primary_byline_id = b.translation_group AND b.locale = 'id'
			WHERE p.status = 'published' AND p.published_at IS NOT NULL
			ORDER BY p.published_at DESC
			LIMIT 50;
		`).all() as Array<{
			title: string;
			slug: string;
			excerpt: string | null;
			published_at: string;
			updated_at: string;
			author_name: string | null;
			featured_image: string | null;
			content: string | null;
			categories: string | null;
		}>;

		const lastBuildDate = posts[0]?.published_at
			? new Date(posts[0].published_at).toUTCString()
			: new Date().toUTCString();

		const itemsXml = posts
			.map((p) => {
				const postUrl = `${base}/${p.slug}`;
				const pubDate = new Date(p.published_at).toUTCString();
				const author = p.author_name || "Redaksi Tujuhcahaya";
				const desc = escapeXml(p.excerpt || p.title);
				const image = rssImage(p.featured_image);
				const cats = (p.categories || "").split("|").filter(Boolean)
					.map((c) => `\n      <category>${escapeXml(c)}</category>`).join("");
				const enclosure = image
					? `\n      <enclosure url="${escapeXml(image.url)}" length="0" type="${image.type}" />` +
						`\n      <media:content url="${escapeXml(image.url)}" medium="image" />`
					: "";
				// Text inside is HTML-escaped, so "]]>" can never appear and close the CDATA early.
				const body = c7PortableToHtml(p.content, base);
				const encoded = body ? `\n      <content:encoded><![CDATA[${body}]]></content:encoded>` : "";
				return `    <item>
      <title>${escapeXml(p.title)}</title>
      <link>${postUrl}</link>
      <guid isPermaLink="true">${postUrl}</guid>
      <pubDate>${pubDate}</pubDate>
      <dc:creator xmlns:dc="http://purl.org/dc/elements/1.1/">${escapeXml(author)}</dc:creator>
      <description>${desc}</description>${cats}${enclosure}${encoded}
    </item>`;
			})
			.join("\n");

		return `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0"
     xmlns:atom="http://www.w3.org/2005/Atom"
     xmlns:dc="http://purl.org/dc/elements/1.1/"
     xmlns:content="http://purl.org/rss/1.0/modules/content/"
     xmlns:media="http://search.yahoo.com/mrss/">
  <channel>
    <title>Tujuhcahaya — Media Independen Game, Teknologi &amp; Musik</title>
    <link>${base}</link>
    <description>Liputan mendalam, perspektif segar kultur pop, teknologi, musik, dan warta independen.</description>
    <language>id-ID</language>
    <lastBuildDate>${lastBuildDate}</lastBuildDate>
    <atom:link href="${base}/rss.xml" rel="self" type="application/rss+xml" />
${itemsXml}
  </channel>
</rss>`;
	} finally {
		db.close();
	}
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
			SELECT updated_at, published_at
			FROM ec_posts
			WHERE status = 'published' AND published_at IS NOT NULL AND (locale = 'id' OR locale IS NULL)
			ORDER BY published_at DESC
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
			SELECT MAX(COALESCE(updated_at, published_at)) AS lm
			FROM ec_posts
			WHERE status = 'published' AND published_at IS NOT NULL AND (locale = 'id' OR locale IS NULL);
		`).get() as { lm?: string | null } | undefined;
		const latestPostIso = toIsoSafe(latestPostRow?.lm);

		const latestPageRow = db.prepare(`
			SELECT MAX(COALESCE(updated_at, published_at)) AS lm
			FROM ec_pages
			WHERE status = 'published';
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
		if (chunk1Iso) {
			entries.push({ loc: `${base}/sitemap-posts-1.xml`, lastmod: chunk1Iso });
		}
		if (chunk2Iso) {
			entries.push({ loc: `${base}/sitemap-posts-2.xml`, lastmod: chunk2Iso });
		}

		const sitemapsXml = entries
			.map((e) => {
				const lmTag = e.lastmod ? `\n    <lastmod>${e.lastmod}</lastmod>` : "";
				return `  <sitemap>\n    <loc>${escapeXml(e.loc)}</loc>${lmTag}\n  </sitemap>`;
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
			SELECT MAX(COALESCE(updated_at, published_at)) AS lm
			FROM ec_posts
			WHERE status = 'published' AND published_at IS NOT NULL AND (locale = 'id' OR locale IS NULL);
		`).get() as { lm?: string | null } | undefined;
		const latestPostIso = toIsoSafe(latestPostRow?.lm);

		const staticRoutes: Array<{ path: string; lastmod: string | null }> = [
			{ path: "/", lastmod: latestPostIso },
			{ path: "/posts", lastmod: latestPostIso },
			{ path: "/live", lastmod: latestPostIso },
			{ path: "/kirim-tulisan", lastmod: null },
		];

		// Exclude internal/stale slugs, group by slug for unique URLs
		const pages = db.prepare(`
			SELECT slug, MAX(COALESCE(updated_at, published_at)) AS updated_at
			FROM ec_pages
			WHERE status = 'published'
			  AND slug NOT IN ('shop', 'cart', 'checkout', 'my-account', 'tujuhcahaya', 'homepage', 'about', 'live')
			GROUP BY slug
			ORDER BY slug ASC;
		`).all() as Array<{ slug: string; updated_at: string | null }>;

		const urls = staticRoutes.map((r) => {
			const lmTag = r.lastmod ? `\n    <lastmod>${r.lastmod}</lastmod>` : "";
			return `  <url>\n    <loc>${escapeXml(`${base}${r.path}`)}</loc>${lmTag}\n  </url>`;
		});

		for (const p of pages) {
			const lastmod = toIsoSafe(p.updated_at);
			const lmTag = lastmod ? `\n    <lastmod>${lastmod}</lastmod>` : "";
			urls.push(`  <url>\n    <loc>${escapeXml(`${base}/${p.slug}`)}</loc>${lmTag}\n  </url>`);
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
 * Generate Sitemap for Taxonomies (Categories with at least 1 published post and real lastmod)
 */
export function generate7cTaxonomiesSitemap(siteUrl: string = "https://www.tujuhcahaya.com"): string {
	const db = getDb();
	const base = siteUrl.replace(/\/$/, "");

	try {
		const categories = db.prepare(`
			SELECT t.slug, MAX(COALESCE(p.updated_at, p.published_at)) AS lastmod
			FROM taxonomies t
			JOIN content_taxonomies ct ON ct.taxonomy_id = t.id AND ct.collection = 'posts'
			JOIN ec_posts p ON p.id = ct.entry_id AND p.status = 'published' AND p.published_at IS NOT NULL
			WHERE t.name = 'category' AND t.locale = 'id'
			GROUP BY t.slug
			ORDER BY t.slug ASC;
		`).all() as Array<{ slug: string; lastmod: string | null }>;

		const urls = categories.map((c) => {
			const lm = toIsoSafe(c.lastmod);
			const lmTag = lm ? `\n    <lastmod>${lm}</lastmod>` : "";
			return `  <url>\n    <loc>${escapeXml(`${base}/category/${c.slug}`)}</loc>${lmTag}\n  </url>`;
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
 * Generate Chunked Posts Sitemap (no deprecated changefreq/priority bloat)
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
			SELECT slug, published_at, updated_at
			FROM ec_posts
			WHERE status = 'published'
			  AND published_at IS NOT NULL
			  AND (locale = 'id' OR locale IS NULL)
			ORDER BY published_at DESC
			LIMIT ? OFFSET ?;
		`).all(limit, offset) as Array<{ slug: string; published_at: string; updated_at: string | null }>;

		const urls = posts.filter((p) => !DUPLICATE_SLUGS.has(p.slug)).map((p) => {
			const lastmod = toIsoSafe(p.updated_at) || toIsoSafe(p.published_at);
			const lmTag = lastmod ? `\n    <lastmod>${lastmod}</lastmod>` : "";
			return `  <url>\n    <loc>${escapeXml(`${base}/${p.slug}`)}</loc>${lmTag}\n  </url>`;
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
 * Generate Google News XML Sitemap for fresh news articles (last 48 hours)
 */
export function generate7cGoogleNewsSitemap(siteUrl: string = "https://www.tujuhcahaya.com"): string {
	const db = getDb();
	const base = siteUrl.replace(/\/$/, "");
	const cutoffIso = new Date(Date.now() - 48 * 60 * 60 * 1000).toISOString();

	try {
		const posts = db.prepare(`
			SELECT title, slug, published_at
			FROM ec_posts
			WHERE status = 'published'
			  AND published_at IS NOT NULL
			  AND (locale = 'id' OR locale IS NULL)
			  AND published_at >= ?
			ORDER BY published_at DESC
			LIMIT 1000;
		`).all(cutoffIso) as Array<{
			title: string;
			slug: string;
			published_at: string;
		}>;

		const itemsXml = posts
			.filter((p) => !DUPLICATE_SLUGS.has(p.slug))
			.map((p) => {
				const postUrl = escapeXml(`${base}/${p.slug}`);
				const pubDate = toIsoSafe(p.published_at) || cutoffIso;
				return `  <url>
    <loc>${postUrl}</loc>
    <news:news>
      <news:publication>
        <news:name>Tujuhcahaya</news:name>
        <news:language>id</news:language>
      </news:publication>
      <news:publication_date>${pubDate}</news:publication_date>
      <news:title>${escapeXml(p.title)}</news:title>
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
