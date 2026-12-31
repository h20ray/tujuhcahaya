/**
 * 7C CMS Image Resolution Utilities
 */

import type { Resolved7cImage } from "./7c-cms-types";
import { C7_CANONICAL_ORIGIN } from "./7c-origin.ts";

export const C7_DEFAULT_FEATURED_IMAGE = "/images/default-featured-image.webp";

function toAbsoluteImageUrl(url: string): string {
	try {
		return new URL(url, C7_CANONICAL_ORIGIN).href;
	} catch {
		return new URL(C7_DEFAULT_FEATURED_IMAGE, C7_CANONICAL_ORIGIN).href;
	}
}

/**
 * Resolve post featured image with fallback to 7C branded placeholder (always absolute URL)
 */
export function resolve7cFeaturedImage(image: unknown, fallbackAlt: string = "Tujuhcahaya"): Resolved7cImage {
	if (image) {
		if (typeof image === "string" && image.trim().length > 0) {
			return { url: toAbsoluteImageUrl(image.trim()), alt: fallbackAlt, isFallback: false };
		}
		if (typeof image === "object" && image !== null) {
			const imgObj = image as { url?: string; src?: string; alt?: string };
			const url = imgObj.url || imgObj.src;
			if (url && typeof url === "string" && url.trim().length > 0) {
				return {
					url: toAbsoluteImageUrl(url.trim()),
					alt: imgObj.alt || fallbackAlt,
					isFallback: false,
				};
			}
		}
	}

	return {
		url: toAbsoluteImageUrl(C7_DEFAULT_FEATURED_IMAGE),
		alt: fallbackAlt,
		isFallback: true,
	};
}
