/**
 * 7C CMS Date & Reading Time Utilities
 */

import type { Locale } from "../i18n/utils";

/**
 * Extract accurate word count from Portable Text blocks or plain text
 */
export function count7cWords(content: unknown): number {
	if (!content) return 0;
	if (typeof content === "string") {
		const trimmed = content.trim();
		return trimmed ? trimmed.split(/\s+/).length : 0;
	}
	if (Array.isArray(content)) {
		let words = 0;
		for (const block of content) {
			if (block && typeof block === "object" && Array.isArray((block as { children?: unknown[] }).children)) {
				for (const child of (block as { children: Array<{ text?: unknown }> }).children) {
					if (typeof child?.text === "string") {
						const trimmed = child.text.trim();
						if (trimmed) words += trimmed.split(/\s+/).length;
					}
				}
			}
		}
		if (words > 0) return words;
	}
	const fallback = JSON.stringify(content).trim();
	return fallback ? fallback.split(/\s+/).length : 0;
}

/**
 * Calculate estimated reading time in minutes from Portable Text content
 */
export function calc7cReadingTime(content: unknown): number {
	const words = count7cWords(content);
	if (words <= 0) return 1;
	return Math.max(1, Math.round(words / 200));
}

/**
 * Format timestamp into formal editorial date
 */
export function format7cDate(dateInput: string | Date | null | undefined, locale: Locale = "id"): string {
	if (!dateInput) return "";
	const date = typeof dateInput === "string" ? new Date(dateInput) : dateInput;
	if (isNaN(date.getTime())) return "";
	const langTag = locale === "en" ? "en-US" : "id-ID";
	return date.toLocaleDateString(langTag, {
		weekday: "long",
		year: "numeric",
		month: "long",
		day: "numeric",
	});
}

/**
 * Format timestamp into compact date (e.g. "29 Sep 2026")
 */
export function format7cCompactDate(dateInput: string | Date | null | undefined, locale: Locale = "id"): string {
	if (!dateInput) return "";
	const date = typeof dateInput === "string" ? new Date(dateInput) : dateInput;
	if (isNaN(date.getTime())) return "";
	const langTag = locale === "en" ? "en-US" : "id-ID";
	return date.toLocaleDateString(langTag, {
		day: "numeric",
		month: "short",
		year: "numeric",
	});
}

/**
 * Determine whether an article's updatedAt timestamp is significantly newer than publishedAt
 * (default threshold: > 24 hours) so we only display a visible "Diperbarui / Updated" badge
 * for meaningful editorial updates rather than immediate post-publish tweaks.
 */
export function is7cSignificantlyUpdated(
	publishedAt: string | Date | null | undefined,
	updatedAt: string | Date | null | undefined,
	thresholdHours: number = 24,
): boolean {
	if (!publishedAt || !updatedAt) return false;
	const pubMs = (publishedAt instanceof Date ? publishedAt : new Date(publishedAt)).getTime();
	const updMs = (updatedAt instanceof Date ? updatedAt : new Date(updatedAt)).getTime();
	if (Number.isNaN(pubMs) || Number.isNaN(updMs)) return false;
	return updMs - pubMs > thresholdHours * 60 * 60 * 1000;
}

