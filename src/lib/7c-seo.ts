/**
 * 7C SEO & Digital Branding Engine
 */

import { getSeoMeta, getHreflangAlternates } from "emdash";

export {
	build7cBreadcrumbsJsonLd,
	build7cArticleJsonLd,
	build7cFaqJsonLd,
	build7cPersonJsonLd,
	build7cHomeJsonLd,
	safeJsonLd,
} from "./7c-seo-schema";

export type SeoEntryInput = Parameters<typeof getSeoMeta>[0];

export interface SeoContext {
	siteTitle: string;
	siteUrl: string;
	path: string;
}

export interface HreflangLink {
	rel: "alternate";
	hreflang: string;
	href: string;
}

/**
 * Known 1:1 Static Page Pairs between Indonesian and English editions
 */
// Only pairs whose English side is a real, indexable page. Institutional pages such as
// /tentang-kami are served in English by src/pages/en/[slug].astro, which is noindex and
// canonical to the Indonesian original, so pairing them would point hreflang at a noindex page.
// Add a pair back once the English page exists and is self-canonical.
const STATIC_PAGE_PAIRS: Record<string, string> = {
	"/": "/en",
	"/posts": "/en/posts",
	"/kirim-tulisan": "/en/submit",
};

const REVERSE_STATIC_PAGE_PAIRS: Record<string, string> = Object.fromEntries(
	Object.entries(STATIC_PAGE_PAIRS).map(([idPath, enPath]) => [enPath, idPath])
);

function normalizeRoutePath(path: string): string {
	const stripped = path.replace(/[?#].*$/, "");
	return stripped.replace(/\/$/, "") || "/";
}

/**
 * Resolve alternate path between Indonesian and English editions for mapped static pages
 */
export function get7cAlternatePath(path: string, target: "id" | "en"): string | null {
	const cleanPath = normalizeRoutePath(path);
	if (target === "en") {
		if (cleanPath in STATIC_PAGE_PAIRS) {
			return STATIC_PAGE_PAIRS[cleanPath];
		}
		if (cleanPath in REVERSE_STATIC_PAGE_PAIRS) {
			return cleanPath;
		}
		return null;
	}

	if (cleanPath in REVERSE_STATIC_PAGE_PAIRS) {
		return REVERSE_STATIC_PAGE_PAIRS[cleanPath];
	}
	if (cleanPath in STATIC_PAGE_PAIRS) {
		return cleanPath;
	}
	return null;
}

/**
 * Generate comprehensive SEO metadata from an EmDash entry
 */
export function get7cSeoMeta(entry: SeoEntryInput | null | undefined, context: SeoContext) {
	if (!entry) {
		return null;
	}

	return getSeoMeta(entry, {
		siteTitle: context.siteTitle,
		siteUrl: context.siteUrl,
		path: context.path.replace(/\/$/, ""),
	});
}

/**
 * Generate valid alternate hreflang links for known 1:1 static routes
 */
export function get7cHreflangLinks(path: string, origin: string): HreflangLink[] {
	const cleanOrigin = origin.replace(/\/$/, "");
	const cleanPath = normalizeRoutePath(path);

	const enPair = STATIC_PAGE_PAIRS[cleanPath];
	if (enPair) {
		const idUrl = `${cleanOrigin}${cleanPath}`;
		const enUrl = `${cleanOrigin}${enPair}`;
		return [
			{ rel: "alternate", hreflang: "id", href: idUrl },
			{ rel: "alternate", hreflang: "en", href: enUrl },
			{ rel: "alternate", hreflang: "x-default", href: idUrl },
		];
	}

	const reversePair = REVERSE_STATIC_PAGE_PAIRS[cleanPath];
	if (reversePair) {
		const idUrl = `${cleanOrigin}${reversePair}`;
		const enUrl = `${cleanOrigin}${cleanPath}`;
		return [
			{ rel: "alternate", hreflang: "id", href: idUrl },
			{ rel: "alternate", hreflang: "en", href: enUrl },
			{ rel: "alternate", hreflang: "x-default", href: idUrl },
		];
	}

	// For unmapped pages, taxonomies, and single post entries, do not emit naive alternates without translation proof.
	return [];
}

/**
 * Resolve database-backed hreflang alternates via EmDash translation_group
 */
export async function get7cContentHreflang(
	collection: string,
	entryId: string,
	origin: string,
): Promise<HreflangLink[]> {
	try {
		const alternates = await getHreflangAlternates(collection, entryId, {
			siteUrl: origin,
		});
		return alternates.map((alt) => ({
			rel: "alternate",
			hreflang: alt.hreflang,
			href: alt.href,
		}));
	} catch {
		return [];
	}
}

/**
 * 7C Bespoke Generator Signature & Canonical Origin
 */
export const C7_GENERATOR_SIGNATURE = "7C Digital Engine (Astro + EmDash)";
export { C7_CANONICAL_ORIGIN } from "./7c-origin";
export { resolve7cCanonicalUrl } from "./7c-seo-canonical";
