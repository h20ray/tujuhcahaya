/**
 * 7C Bespoke RSS 2.0 Feed Generator
 *
 * Extracted from 7c-feeds.ts to enforce 7C Monolith Guard (< 300 LOC).
 */

import sqlite3 from "node:sqlite";
import duplicateRedirects from "../data/duplicate-redirects.json";
import { c7PortableToHtml } from "./7c-portable-html";
import { evaluate7cPostIndexability } from "./7c-seo-quality";

const DUPLICATE_SLUGS = new Set(Object.keys(duplicateRedirects));

export const C7_PUBLISHED_ID_POST_FILTER = `
	p.status = 'published'
	AND p.deleted_at IS NULL
	AND p.published_at IS NOT NULL
	AND (p.locale = 'id' OR p.locale IS NULL)
	AND COALESCE(s.seo_no_index, 0) = 0
`;

export function escape7cXml(unsafe: string | null | undefined): string {
	if (!unsafe) return "";
	return unsafe
		.replace(/&/g, "&amp;")
		.replace(/</g, "&lt;")
		.replace(/>/g, "&gt;")
		.replace(/"/g, "&quot;")
		.replace(/'/g, "&apos;");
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
	const type =
		ext === "png"
			? "image/png"
			: ext === "webp"
				? "image/webp"
				: ext === "gif"
					? "image/gif"
					: "image/jpeg";
	return { url, type };
}

/**
 * Generate standard RSS 2.0 feed for the latest 50 indexable articles
 */
export function generate7cRssFeed(siteUrl: string = "https://www.tujuhcahaya.com"): string {
	const db = new sqlite3.DatabaseSync("data.db");
	const base = siteUrl.replace(/\/$/, "");

	try {
		const rawPosts = db.prepare(`
			SELECT p.title, p.slug, p.excerpt, p.published_at, p.updated_at,
			       p.featured_image, p.content,
			       b.display_name as author_name,
			       (SELECT GROUP_CONCAT(t.label, '|') FROM content_taxonomies ct
			         JOIN taxonomies t ON t.id = ct.taxonomy_id AND t.name = 'category'
			        WHERE ct.entry_id = p.id AND ct.collection = 'posts') AS categories
			FROM ec_posts p
			LEFT JOIN _emdash_seo s ON s.collection = 'posts' AND s.content_id = p.id
			LEFT JOIN _emdash_bylines b ON p.primary_byline_id = b.translation_group AND b.locale = 'id'
			WHERE ${C7_PUBLISHED_ID_POST_FILTER}
			ORDER BY p.published_at DESC
			LIMIT 80;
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

		const posts = rawPosts
			.filter(
				(p) =>
					!DUPLICATE_SLUGS.has(p.slug) &&
					evaluate7cPostIndexability({
						title: p.title,
						slug: p.slug,
						content: p.content,
						featuredImage: p.featured_image,
					}).indexable,
			)
			.slice(0, 50);

		const lastBuildDate = posts[0]?.published_at
			? new Date(posts[0].published_at).toUTCString()
			: new Date().toUTCString();

		const itemsXml = posts
			.map((p) => {
				const postUrl = `${base}/${p.slug}`;
				const pubDate = new Date(p.published_at).toUTCString();
				const author = p.author_name || "Redaksi Tujuhcahaya";
				const desc = escape7cXml(p.excerpt || p.title);
				const image = rssImage(p.featured_image);
				const cats = (p.categories || "")
					.split("|")
					.filter(Boolean)
					.map((c) => `\n      <category>${escape7cXml(c)}</category>`)
					.join("");
				const enclosure = image
					? `\n      <enclosure url="${escape7cXml(image.url)}" length="0" type="${image.type}" />` +
						`\n      <media:content url="${escape7cXml(image.url)}" medium="image" />`
					: "";
				const body = c7PortableToHtml(p.content, base);
				const encoded = body ? `\n      <content:encoded><![CDATA[${body}]]></content:encoded>` : "";
				return `    <item>
      <title>${escape7cXml(p.title)}</title>
      <link>${postUrl}</link>
      <guid isPermaLink="true">${postUrl}</guid>
      <pubDate>${pubDate}</pubDate>
      <dc:creator xmlns:dc="http://purl.org/dc/elements/1.1/">${escape7cXml(author)}</dc:creator>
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
