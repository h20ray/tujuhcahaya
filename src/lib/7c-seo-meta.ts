/**
 * 7C SEO Meta Description Builder
 */

/**
 * Clean and truncate an excerpt or fallback text into a valid meta description.
 * - Strips trailing WordPress/CMS ellipsis markers (`[…]`, `[...]`, `...`, `…`)
 * - If longer than `max`, cuts at the last sentence end before `max` when > 80 chars
 * - Otherwise cuts at the last word boundary before `max` and appends `…`
 */
export function build7cMetaDescription(text: string, max = 150): string {
	const cleaned = (text ?? "")
		.replace(/\s+/g, " ")
		.trim()
		.replace(/\s*(?:\[…\]|\[\.\.\.\]|…|\.\.\.)\s*$/, "")
		.trim();

	if (!cleaned || cleaned.length <= max) {
		return cleaned;
	}

	const slice = cleaned.slice(0, max);
	const sentenceMatches = [...slice.matchAll(/[.!?](?=\s|$)/g)];
	const lastSentence = sentenceMatches.at(-1);
	if (lastSentence && lastSentence.index !== undefined && lastSentence.index + 1 > 80) {
		return slice.slice(0, lastSentence.index + 1).trim();
	}

	const wordSlice = cleaned.slice(0, Math.max(1, max - 1));
	const lastSpace = wordSlice.lastIndexOf(" ");
	const base = lastSpace > 0 ? wordSlice.slice(0, lastSpace) : wordSlice;
	return `${base.replace(/[,;:\s]+$/, "")}…`;
}

/**
 * Build a clean SERP-friendly <title> that prevents suffix overflow past `max` chars.
 * Strips any upstream ` | SiteTitle` or ` — SiteTitle` suffix before deciding whether
 * to append ` — ${siteTitle}`.
 */
export function build7cPageTitle(rawTitle: string, siteTitle: string, max = 60): string {
	const cleaned = (rawTitle ?? "").replace(/\s+/g, " ").trim();
	const brand = (siteTitle ?? "").trim();
	if (!cleaned) return brand;
	if (!brand) return cleaned;

	if (
		cleaned === brand ||
		cleaned.startsWith(`${brand} — `) ||
		cleaned.startsWith(`${brand} | `)
	) {
		return cleaned;
	}

	const escapedBrand = brand.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
	const stripped = cleaned
		.replace(new RegExp(`\\s*[|\\-—–]\\s*${escapedBrand}$`, "i"), "")
		.trim();
	const base = stripped || cleaned;
	const suffix = ` — ${brand}`;

	return base.length + suffix.length <= max ? `${base}${suffix}` : base;
}
