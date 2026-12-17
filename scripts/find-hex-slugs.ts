/**
 * One-off diagnostic script to detect post slugs ending in `-[0-9a-f]{8}`
 * from local SQLite (`data.db`) or sitemap XML data, look up candidate
 * original slugs without the hex suffix, and output a proposed mapping
 * to stdout (and optional `--out <file>`) WITHOUT modifying
 * `src/data/duplicate-redirects.json`.
 *
 * Usage:
 *   node scripts/find-hex-slugs.ts [--db data.db] [--sitemap https://www.tujuhcahaya.com/sitemap_index.xml] [--out proposed-hex-redirects.json]
 */

import fs from "node:fs";
import path from "node:path";
import sqlite3 from "node:sqlite";

const HEX_SUFFIX_RE = /^(.*)-([0-9a-f]{8})$/;

interface PostRecord {
	slug: string;
	title?: string;
	status?: string;
	locale?: string;
	publishedAt?: string | null;
}

interface HexSlugProposal {
	hexSlug: string;
	hexSuffix: string;
	baseSlug: string;
	exactOriginalExists: boolean;
	proposedRedirectTarget: string | null;
	alreadyInDuplicateRedirects: boolean;
	existingRedirectTarget: string | null;
	title?: string;
	status?: string;
	locale?: string;
}

function parseArgs(argv: string[]): { dbPath?: string; sitemap?: string; outPath?: string; help: boolean } {
	const args: { dbPath?: string; sitemap?: string; outPath?: string; help: boolean } = { help: false };
	for (let i = 0; i < argv.length; i++) {
		const a = argv[i];
		if (a === "--help" || a === "-h") args.help = true;
		else if (a === "--db" && argv[i + 1]) args.dbPath = argv[++i];
		else if (a === "--sitemap" && argv[i + 1]) args.sitemap = argv[++i];
		else if (a === "--out" && argv[i + 1]) args.outPath = argv[++i];
	}
	return args;
}

function loadDuplicateRedirectsReadOnly(repoRoot: string): Record<string, string> {
	const redirectsPath = path.join(repoRoot, "src", "data", "duplicate-redirects.json");
	if (!fs.existsSync(redirectsPath)) return {};
	try {
		return JSON.parse(fs.readFileSync(redirectsPath, "utf8")) as Record<string, string>;
	} catch {
		return {};
	}
}

function collectFromSqlite(dbPath: string): PostRecord[] {
	const db = new sqlite3.DatabaseSync(dbPath, { readOnly: true });
	try {
		const rows = db.prepare(
			"SELECT slug, title, status, locale, published_at FROM ec_posts WHERE slug IS NOT NULL ORDER BY published_at DESC",
		).all() as Array<{ slug: string; title?: string; status?: string; locale?: string; published_at?: string | null }>;
		return rows.map((r) => ({
			slug: r.slug.trim(),
			title: r.title,
			status: r.status,
			locale: r.locale,
			publishedAt: r.published_at ?? null,
		}));
	} finally {
		db.close();
	}
}

async function readXmlSource(source: string): Promise<string> {
	if (/^https?:\/\//i.test(source)) {
		const res = await fetch(source);
		if (!res.ok) throw new Error(`Failed to fetch sitemap ${source}: HTTP ${res.status}`);
		return await res.text();
	}
	return fs.readFileSync(source, "utf8");
}

function extractLocs(xml: string): string[] {
	return Array.from(xml.matchAll(/<loc>\s*([^<\s]+)\s*<\/loc>/gi), (m) => m[1].trim());
}

async function collectFromSitemap(source: string): Promise<PostRecord[]> {
	const xml = await readXmlSource(source);
	const isIndex = /<sitemapindex\b/i.test(xml);
	const urls: string[] = [];

	if (isIndex) {
		const childSitemaps = extractLocs(xml).filter((u) => /sitemap-posts|posts/i.test(u));
		const targets = childSitemaps.length > 0 ? childSitemaps : extractLocs(xml);
		for (const childUrl of targets) {
			const childXml = await readXmlSource(childUrl);
			urls.push(...extractLocs(childXml));
		}
	} else {
		urls.push(...extractLocs(xml));
	}

	const records: PostRecord[] = [];
	for (const rawUrl of urls) {
		try {
			const pathname = new URL(rawUrl).pathname.replace(/^\/+|\/+$/g, "");
			if (!pathname || pathname.includes("/")) continue;
			records.push({ slug: decodeURIComponent(pathname) });
		} catch {
			// Skip malformed URLs
		}
	}
	return records;
}

export function findHexSlugProposals(
	records: PostRecord[],
	existingRedirects: Record<string, string> = {},
): {
	totalSlugsScanned: number;
	hexSlugsFound: number;
	matchedOriginals: number;
	unmatchedHexSlugs: number;
	proposedRedirects: Record<string, string>;
	details: HexSlugProposal[];
} {
	const allSlugs = new Set(records.map((r) => r.slug));
	const details: HexSlugProposal[] = [];
	const proposedRedirects: Record<string, string> = {};

	for (const rec of records) {
		const match = HEX_SUFFIX_RE.exec(rec.slug);
		if (!match) continue;
		const baseSlug = match[1];
		const hexSuffix = match[2];
		const exactOriginalExists = allSlugs.has(baseSlug);
		const alreadyMapped = Object.prototype.hasOwnProperty.call(existingRedirects, rec.slug);
		const proposedRedirectTarget = exactOriginalExists ? baseSlug : null;

		if (proposedRedirectTarget && !alreadyMapped) {
			proposedRedirects[rec.slug] = proposedRedirectTarget;
		}

		details.push({
			hexSlug: rec.slug,
			hexSuffix,
			baseSlug,
			exactOriginalExists,
			proposedRedirectTarget,
			alreadyInDuplicateRedirects: alreadyMapped,
			existingRedirectTarget: alreadyMapped ? existingRedirects[rec.slug] : null,
			...(rec.title !== undefined ? { title: rec.title } : {}),
			...(rec.status !== undefined ? { status: rec.status } : {}),
			...(rec.locale !== undefined ? { locale: rec.locale } : {}),
		});
	}

	return {
		totalSlugsScanned: allSlugs.size,
		hexSlugsFound: details.length,
		matchedOriginals: details.filter((d) => d.exactOriginalExists).length,
		unmatchedHexSlugs: details.filter((d) => !d.exactOriginalExists).length,
		proposedRedirects,
		details,
	};
}

async function main() {
	const args = parseArgs(process.argv.slice(2));
	if (args.help) {
		console.log("Usage: node scripts/find-hex-slugs.ts [--db data.db] [--sitemap <url-or-file>] [--out <file>]");
		return;
	}

	const repoRoot = path.resolve(import.meta.dirname, "..");
	const defaultDb = path.join(repoRoot, "data.db");
	const dbPath = args.dbPath ? path.resolve(args.dbPath) : fs.existsSync(defaultDb) ? defaultDb : undefined;

	let records: PostRecord[] = [];
	let sourceLabel = "";

	if (args.sitemap) {
		sourceLabel = `sitemap:${args.sitemap}`;
		records = await collectFromSitemap(args.sitemap);
	} else if (dbPath && fs.existsSync(dbPath)) {
		sourceLabel = `sqlite:${dbPath}`;
		records = collectFromSqlite(dbPath);
	} else {
		console.error("No local data.db found and no --sitemap specified. Pass --db <path> or --sitemap <url-or-file>.");
		process.exitCode = 1;
		return;
	}

	const existingRedirects = loadDuplicateRedirectsReadOnly(repoRoot);
	const report = {
		generatedAt: new Date().toISOString(),
		source: sourceLabel,
		...findHexSlugProposals(records, existingRedirects),
	};

	const json = JSON.stringify(report, null, 2);
	console.log(json);

	if (args.outPath) {
		const resolvedOut = path.resolve(args.outPath);
		fs.writeFileSync(resolvedOut, `${json}\n`, "utf8");
		console.error(`Wrote proposed hex-slug report to ${resolvedOut}`);
	}
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(import.meta.filename)) {
	main().catch((err) => {
		console.error(err);
		process.exit(1);
	});
}
