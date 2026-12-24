import { defineMiddleware } from "astro:middleware";
import duplicateRedirects from "./data/duplicate-redirects.json";

/**
 * 7C Security Headers Middleware
 * Protects SSR and API endpoints from clickjacking, MIME confusion, and insecure transport.
 */
// Dead WordPress endpoints: tell crawlers they are gone for good.
const GONE_PATHS = /^\/(?:wp-admin(?:\/.*)?|wp-login\.php|wp-json(?:\/.*)?|wp-content\/themes\/.*|xmlrpc\.php)$/i;

function isPublicCacheableHtml(request: Request, url: URL, response: Response): boolean {
	if (request.method !== "GET" && request.method !== "HEAD") return false;
	if (response.status !== 200) return false;
	const contentType = response.headers.get("content-type") || "";
	if (!contentType.includes("text/html")) return false;
	if (contentType.includes("text/event-stream")) return false;
	const path = url.pathname;
	if (
		path.startsWith("/_emdash") ||
		path.startsWith("/api/") ||
		path.startsWith("/wp-admin")
	) {
		return false;
	}
	if (url.searchParams.has("preview") || url.searchParams.has("draft")) return false;
	const cookie = request.headers.get("cookie") || "";
	if (/(?:^|;\s*)(emdash[_-]?session|emdash_auth|better-auth\.session_token)=/i.test(cookie)) {
		return false;
	}
	return true;
}


export const onRequest = defineMiddleware(async (context, next) => {
	const pathname = context.url.pathname;
	const isPublicRead = context.request.method === "GET" || context.request.method === "HEAD";
	const isInternalPath = pathname.startsWith("/_emdash") || pathname.startsWith("/api/");

	if (context.url.hostname === "tujuhcahaya.com") {
		const targetPath =
			pathname.length > 1 && !isInternalPath ? pathname.replace(/\/+$/, "") || "/" : pathname;
		return new Response(null, {
			status: 301,
			headers: {
				Location: `https://www.tujuhcahaya.com${targetPath}${context.url.search}`,
			},
		});
	}
	if (GONE_PATHS.test(pathname)) {
		return new Response("Gone", {
			status: 410,
			headers: { "Content-Type": "text/plain; charset=utf-8", "X-Robots-Tag": "noindex" },
		});
	}
	// Near-duplicate posts: 301 straight to the canonical keeper (see src/data/duplicate-redirects.json).
	const dupPath = pathname.replace(/^\/(en\/)?/, "").replace(/\/+$/, "");
	let keeper: string | undefined;
	try {
		keeper = (duplicateRedirects as Record<string, string>)[decodeURIComponent(dupPath)];
	} catch {}
	if (keeper) {
		return new Response(null, {
			status: 301,
			headers: { Location: `https://www.tujuhcahaya.com/${keeper}` },
		});
	}
	// Canonical trailing-slash normalization: 301 /slug/ -> /slug to prevent GSC URL fragmentation.
	if (isPublicRead && !isInternalPath && pathname.length > 1 && pathname.endsWith("/")) {
		const cleanPath = pathname.replace(/\/+$/, "") || "/";
		return new Response(null, {
			status: 301,
			headers: {
				Location: `${context.url.origin}${cleanPath}${context.url.search}`,
			},
		});
	}
	const response = await next();

	// CDN-cache public HTML only. Browsers revalidate (max-age=0); new article
	// URLs are a cache miss until first request. Never on admin, API, SSE, or previews.
	if (isPublicCacheableHtml(context.request, context.url, response)) {
		response.headers.set(
			"Cache-Control",
			"public, max-age=0, s-maxage=600, stale-while-revalidate=86400",
		);
	}

	// Guard against clickjacking attacks
	response.headers.set("X-Frame-Options", "SAMEORIGIN");

	// Prevent MIME-sniffing
	response.headers.set("X-Content-Type-Options", "nosniff");

	// Privacy and referrer leakage protection
	response.headers.set("Referrer-Policy", "strict-origin-when-cross-origin");

	// Enforce HTTPS
	response.headers.set(
		"Strict-Transport-Security",
		"max-age=31536000; includeSubDomains; preload",
	);

	// Restrict unnecessary browser capabilities
	response.headers.set(
		"Permissions-Policy",
		"camera=(), microphone=(), geolocation=()",
	);

	return response;
});
