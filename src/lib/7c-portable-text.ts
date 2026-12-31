/**
 * 7C Portable Text Intelligence — Headings, TOC, Midpoint Split, FAQ & HTML Block Enhancer
 *
 * Pure, dependency-free helpers operating on EmDash Portable Text arrays.
 */

export interface C7HeadingItem {
	id: string;
	text: string;
	level: 2 | 3;
}

export interface C7FaqItem {
	question: string;
	answer: string;
}

interface PtSpan {
	text?: unknown;
}

interface PtBlock {
	_type?: string;
	_key?: string;
	style?: string;
	listItem?: string;
	children?: PtSpan[];
	html?: string;
	isolated?: boolean;
	items?: Array<{ question?: unknown; answer?: unknown }>;
	alt?: string;
	[key: string]: unknown;
}

const FAQ_HEADING_PATTERN =
	/\b(?:faq|frequently asked questions|pertanyaan yang sering diajukan|pertanyaan umum|tanya jawab)\b/i;

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === "object" && value !== null && !Array.isArray(value);
}

function escapeAttr(value: string): string {
	return value
		.replace(/&/g, "&amp;")
		.replace(/"/g, "&quot;")
		.replace(/</g, "&lt;")
		.replace(/>/g, "&gt;");
}

/**
 * Deterministic, SEO-friendly ASCII anchor slug for headings (H2/H3 jump links).
 */
export function slugify7cHeading(text: string): string {
	const raw = (text ?? "")
		.normalize("NFKD")
		.replace(/[\u0300-\u036f]/g, "")
		.toLowerCase()
		.replace(/[^a-z0-9\s-]/g, " ")
		.trim()
		.replace(/[\s_-]+/g, "-");

	if (!raw) return "bagian";
	if (raw.length <= 72) return raw;

	const sliced = raw.slice(0, 72);
	const lastDash = sliced.lastIndexOf("-");
	const clean = (lastDash > 24 ? sliced.slice(0, lastDash) : sliced).replace(/-+$/, "");
	return clean || "bagian";
}

function nextUniqueId(base: string, used: Map<string, number>): string {
	const count = used.get(base) ?? 0;
	used.set(base, count + 1);
	return count === 0 ? base : `${base}-${count + 1}`;
}

/**
 * Extract plain normalized text from a Portable Text block node.
 */
export function extract7cBlockText(block: unknown): string {
	if (!isRecord(block) || !Array.isArray(block.children)) return "";
	const parts: string[] = [];
	for (const child of block.children) {
		if (isRecord(child) && typeof child.text === "string") {
			parts.push(child.text);
		}
	}
	return parts.join("").replace(/\s+/g, " ").trim();
}

function stripHtmlTags(html: string): string {
	return html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
}

function annotateHtmlHeadings(
	html: string,
	used: Map<string, number>,
	headings: C7HeadingItem[],
): string {
	return html.replace(
		/<(h[1-3])([^>]*)>([\s\S]*?)<\/\1>/gi,
		(_match, rawTag: string, rawAttrs: string, inner: string) => {
			const lowerTag = rawTag.toLowerCase();
			const outTag = lowerTag === "h1" ? "h2" : lowerTag;
			const level: 2 | 3 = outTag === "h3" ? 3 : 2;
			const text = stripHtmlTags(inner);
			if (!text) return `<${outTag}${rawAttrs}>${inner}</${outTag}>`;

			const existingIdMatch = rawAttrs.match(/\bid\s*=\s*(?:"([^"]+)"|'([^']+)'|([^\s>]+))/i);
			if (existingIdMatch) {
				const existingId = (existingIdMatch[1] || existingIdMatch[2] || existingIdMatch[3] || "").trim();
				if (existingId) {
					used.set(existingId, (used.get(existingId) ?? 0) + 1);
					headings.push({ id: existingId, text, level });
					return `<${outTag}${rawAttrs}>${inner}</${outTag}>`;
				}
			}

			const id = nextUniqueId(slugify7cHeading(text), used);
			headings.push({ id, text, level });
			return `<${outTag} id="${escapeAttr(id)}"${rawAttrs}>${inner}</${outTag}>`;
		},
	);
}

/**
 * Extract all H2/H3 headings (including H1 demoted to H2) with deterministic unique IDs.
 */
export function extract7cHeadings(value: unknown): C7HeadingItem[] {
	return annotate7cPortableTextHeadings(value).headings;
}

/**
 * Annotate cloned Portable Text blocks with deterministic `c7HeadingId` and fallback image alt.
 * Never mutates the caller's array or block objects.
 */
export function annotate7cPortableTextHeadings<T>(
	value: T,
	fallbackAlt?: string,
): { value: T; headings: C7HeadingItem[] } {
	if (!Array.isArray(value)) {
		return { value, headings: [] };
	}

	const used = new Map<string, number>();
	const headings: C7HeadingItem[] = [];
	const annotated = value.map((rawBlock) => {
		if (!isRecord(rawBlock)) return rawBlock;
		const block = rawBlock as PtBlock;

		if (
			block._type === "block" &&
			!block.listItem &&
			(block.style === "h1" || block.style === "h2" || block.style === "h3")
		) {
			const text = extract7cBlockText(block);
			if (!text) return block;
			const level: 2 | 3 = block.style === "h3" ? 3 : 2;
			const id = nextUniqueId(slugify7cHeading(text), used);
			headings.push({ id, text, level });
			return { ...block, c7HeadingId: id };
		}

		if (block._type === "htmlBlock" && !block.isolated && typeof block.html === "string") {
			const updatedHtml = annotateHtmlHeadings(block.html, used, headings);
			return {
				...block,
				html: updatedHtml,
				...(fallbackAlt ? { c7FallbackAlt: fallbackAlt } : {}),
			};
		}

		if (block._type === "image" && fallbackAlt) {
			return { ...block, c7FallbackAlt: fallbackAlt };
		}

		return block;
	});

	return { value: annotated as unknown as T, headings };
}

/**
 * Find a safe midpoint boundary between standalone normal paragraphs for contextual inline related links.
 * Never splits inside lists, blockquotes, or immediately after a heading.
 */
export function split7cPortableTextAtMidpoint(
	blocks: unknown[],
	minBlocks = 8,
): { before: unknown[]; after: unknown[] } | null {
	if (!Array.isArray(blocks) || blocks.length < minBlocks) return null;

	const isStandaloneParagraph = (node: unknown): boolean => {
		if (!isRecord(node)) return false;
		if (node._type !== "block") return false;
		if (node.listItem) return false;
		const style = typeof node.style === "string" ? node.style : "normal";
		if (style !== "normal") return false;
		return extract7cBlockText(node).length >= 40;
	};

	const isUnsafeFollower = (node: unknown): boolean => {
		if (!isRecord(node)) return false;
		if (node._type !== "block") return false;
		return Boolean(node.listItem) || node.style === "blockquote";
	};

	const minIndex = 2;
	const maxIndex = blocks.length - 3;
	const target = Math.floor(blocks.length * 0.45);

	for (let offset = 0; offset <= blocks.length; offset++) {
		const candidates = offset === 0 ? [target] : [target + offset, target - offset];
		for (const idx of candidates) {
			if (idx < minIndex || idx > maxIndex) continue;
			if (isStandaloneParagraph(blocks[idx]) && !isUnsafeFollower(blocks[idx + 1])) {
				return {
					before: blocks.slice(0, idx + 1),
					after: blocks.slice(idx + 1),
				};
			}
		}
	}

	return null;
}

/**
 * Extract structured FAQ Q&A pairs from explicit FAQ blocks or an FAQ heading section.
 */
export function extract7cFaqsFromPortableText(value: unknown): C7FaqItem[] {
	if (!Array.isArray(value)) return [];

	const faqs: C7FaqItem[] = [];
	const seen = new Set<string>();
	const pushFaq = (question: string, answer: string) => {
		const q = question.replace(/\s+/g, " ").trim();
		const a = answer.replace(/\s+/g, " ").trim();
		if (q.length < 10 || q.length > 240 || a.length < 20) return;
		const key = q.toLowerCase();
		if (seen.has(key)) return;
		seen.add(key);
		faqs.push({ question: q, answer: a });
	};

	let inFaqSection = false;
	let currentQuestion: string | null = null;
	let currentAnswers: string[] = [];

	const flushCurrent = () => {
		if (currentQuestion && currentAnswers.length > 0) {
			pushFaq(currentQuestion, currentAnswers.join(" "));
		}
		currentQuestion = null;
		currentAnswers = [];
	};

	for (const raw of value) {
		if (!isRecord(raw)) continue;
		const block = raw as PtBlock;

		if ((block._type === "faq" || block._type === "faqSection") && Array.isArray(block.items)) {
			flushCurrent();
			for (const item of block.items) {
				if (typeof item?.question === "string" && typeof item?.answer === "string") {
					pushFaq(item.question, item.answer);
				}
			}
			continue;
		}

		if (block._type !== "block") continue;

		const style = typeof block.style === "string" ? block.style : "normal";
		const text = extract7cBlockText(block);

		if (!block.listItem && (style === "h1" || style === "h2")) {
			flushCurrent();
			inFaqSection = FAQ_HEADING_PATTERN.test(text);
			continue;
		}

		if (!inFaqSection) continue;

		if (!block.listItem && (style === "h3" || style === "h4")) {
			flushCurrent();
			if (text.endsWith("?")) {
				currentQuestion = text;
			}
			continue;
		}

		if (currentQuestion && text) {
			currentAnswers.push(text);
		}
	}

	flushCurrent();
	return faqs;
}

/**
 * Enhance raw HTML blocks for mobile table overflow safety, single-H1 guard, and image lazy loading / alt fallback.
 */
export function enhance7cHtmlBlock(
	html: string,
	fallbackAlt: string = "Ilustrasi Tujuhcahaya",
): string {
	if (!html) return "";

	// Demote any stray <h1> inside raw HTML blocks to <h2>
	let out = html
		.replace(/<h1(\b[^>]*)>/gi, "<h2$1>")
		.replace(/<\/h1>/gi, "</h2>");

	// Wrap raw <table> blocks in horizontal scroll container unless already wrapped
	if (!/class\s*=\s*["'][^"']*(?:c7-table-scroll|emdash-table-wrapper)[^"']*["']/i.test(out)) {
		out = out.replace(/<table\b[\s\S]*?<\/table>/gi, (tableHtml) => {
			return `<div class="c7-table-scroll">${tableHtml}</div>`;
		});
	}

	// Ensure prose HTML images have loading="lazy" and non-empty descriptive alt fallback
	const safeAlt = escapeAttr(fallbackAlt.trim() || "Ilustrasi Tujuhcahaya");
	out = out.replace(/<img\b([^>]*?)\s*\/?>/gi, (_match, rawAttrs: string) => {
		let attrs = rawAttrs;
		if (!/\bloading\s*=/i.test(attrs)) {
			attrs += ' loading="lazy"';
		}
		if (!/\balt\s*=/i.test(attrs)) {
			attrs += ` alt="${safeAlt}"`;
		} else {
			attrs = attrs.replace(/\balt\s*=\s*(?:""|'')/i, `alt="${safeAlt}"`);
		}
		return `<img${attrs} />`;
	});

	return out;
}
