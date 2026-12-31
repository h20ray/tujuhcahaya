import { C7_CANONICAL_ORIGIN } from "./7c-origin.ts";

/**
 * Resolve strict, absolute canonical URL matching 7C standards
 */
export function resolve7cCanonicalUrl(
	path: string,
	customCanonical?: string | null,
	keepParams: string[] = ["cursor", "page"],
): string {
	const raw = customCanonical && customCanonical.trim() ? customCanonical.trim() : path;
	try {
		const parsed = new URL(raw || "/", C7_CANONICAL_ORIGIN);
		const cleanPathname = parsed.pathname === "/" ? "/" : parsed.pathname.replace(/\/$/, "");
		const kept = new URLSearchParams();
		for (const key of keepParams) {
			for (const val of parsed.searchParams.getAll(key)) {
				if (val !== "") {
					kept.append(key, val);
				}
			}
		}
		const query = kept.toString();
		return `${C7_CANONICAL_ORIGIN}${cleanPathname}${query ? `?${query}` : ""}`;
	} catch {
		const stripped = (path || "/").replace(/[?#].*$/, "");
		const cleanPath = stripped === "/" || stripped === "" ? "/" : stripped.replace(/\/$/, "");
		return `${C7_CANONICAL_ORIGIN}${cleanPath}`;
	}
}
