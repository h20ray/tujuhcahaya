/**
 * 7C Schema.org JSON-LD Builders
 */

import { C7_CANONICAL_ORIGIN } from "./7c-origin";
import { resolve7cCanonicalUrl } from "./7c-seo-canonical";
import { C7_DEFAULT_FEATURED_IMAGE } from "./7c-cms-images";

/**
 * Generate Schema.org BreadcrumbList JSON-LD
 */
export function build7cBreadcrumbsJsonLd(items: Array<{ name: string; url: string }>) {
	return {
		"@context": "https://schema.org",
		"@type": "BreadcrumbList",
		"itemListElement": items.map((item, idx) => ({
			"@type": "ListItem",
			"position": idx + 1,
			"name": item.name,
			"item": item.url.startsWith("http") ? item.url : `${C7_CANONICAL_ORIGIN}${item.url}`,
		})),
	};
}

/**
 * Generate Schema.org NewsArticle JSON-LD optimized for Google Search, News & Discover
 */
export function build7cArticleJsonLd(params: {
	title: string;
	description?: string | null;
	url: string;
	imageUrl?: string | null;
	imageWidth?: number | null;
	imageHeight?: number | null;
	datePublished?: string | null;
	dateModified?: string | null;
	authorName: string;
	authorUrl?: string | null;
	authorRole?: string | null;
	category?: string | null;
	tags?: string[] | null;
	wordCount?: number | null;
	locale?: string | null;
}) {
	const canonicalUrl = resolve7cCanonicalUrl(params.url);
	const image = params.imageUrl || new URL(C7_DEFAULT_FEATURED_IMAGE, C7_CANONICAL_ORIGIN).href;
	const inLanguage = params.locale === "en" ? "en-US" : "id-ID";
	const keywords =
		Array.isArray(params.tags) && params.tags.length > 0
			? params.tags.filter(Boolean).join(", ")
			: undefined;

	return {
		"@context": "https://schema.org",
		"@type": "NewsArticle",
		"mainEntityOfPage": {
			"@type": "WebPage",
			"@id": canonicalUrl,
		},
		"url": canonicalUrl,
		"inLanguage": inLanguage,
		"isAccessibleForFree": true,
		"isPartOf": {
			"@id": `${C7_CANONICAL_ORIGIN}/#website`,
		},
		"headline": params.title,
		"description": params.description || undefined,
		"image": [
			{
				"@type": "ImageObject",
				"url": image,
				...(params.imageWidth ? { "width": params.imageWidth } : {}),
				...(params.imageHeight ? { "height": params.imageHeight } : {}),
			},
		],
		"datePublished": params.datePublished ? new Date(params.datePublished).toISOString() : undefined,
		"dateModified": params.dateModified
			? new Date(params.dateModified).toISOString()
			: params.datePublished
			? new Date(params.datePublished).toISOString()
			: undefined,
		"articleSection": params.category || undefined,
		"keywords": keywords,
		"wordCount": params.wordCount && params.wordCount > 0 ? params.wordCount : undefined,
		"author": {
			"@type": "Person",
			"name": params.authorName,
			"url": params.authorUrl ? (params.authorUrl.startsWith("http") ? params.authorUrl : `${C7_CANONICAL_ORIGIN}${params.authorUrl}`) : undefined,
			"jobTitle": params.authorRole || undefined,
		},
		"publisher": {
			"@id": `${C7_CANONICAL_ORIGIN}/#organization`,
		},
	};
}

/**
 * Generate Schema.org FAQPage JSON-LD
 */
export function build7cFaqJsonLd(faqs: Array<{ question: string; answer: string }>) {
	return {
		"@context": "https://schema.org",
		"@type": "FAQPage",
		"mainEntity": faqs.map((faq) => ({
			"@type": "Question",
			"name": faq.question,
			"acceptedAnswer": {
				"@type": "Answer",
				"text": faq.answer,
			},
		})),
	};
}

/**
 * Generate Schema.org Person JSON-LD
 */
export function build7cPersonJsonLd(author: {
	name: string;
	role?: string | null;
	bio?: string | null;
	avatarUrl?: string | null;
	archiveUrl?: string | null;
	websiteUrl?: string | null;
}) {
	return {
		"@context": "https://schema.org",
		"@type": "Person",
		"name": author.name,
		"jobTitle": author.role || undefined,
		"description": author.bio || undefined,
		"image": author.avatarUrl || undefined,
		"url": author.archiveUrl ? `${C7_CANONICAL_ORIGIN}${author.archiveUrl}` : undefined,
		"sameAs": author.websiteUrl ? [author.websiteUrl] : undefined,
		"worksFor": {
			"@id": `${C7_CANONICAL_ORIGIN}/#organization`,
		},
	};
}

/**
 * Generate comprehensive Schema.org WebSite and NewsMediaOrganization JSON-LD
 * Directly correlates website identity with Google Knowledge Graph
 */
export function build7cHomeJsonLd(locale: string = "id") {
	const isEn = locale === "en";
	const siteDescription = isEn
		? "Independent digital news publication providing in-depth journalism, critical analysis, and fresh perspectives across gaming, technology, music, and pop culture."
		: "Media warta independen menyajikan liputan mendalam, perspektif segar kultur digital, game, teknologi, musik, serta ulasan kritis tanpa kompromi.";
	const searchTarget = isEn
		? `${C7_CANONICAL_ORIGIN}/en/search?q={search_term_string}`
		: `${C7_CANONICAL_ORIGIN}/cari?q={search_term_string}`;

	return [
		{
			"@context": "https://schema.org",
			"@type": "WebSite",
			"@id": `${C7_CANONICAL_ORIGIN}/#website`,
			"url": `${C7_CANONICAL_ORIGIN}/`,
			"name": "Tujuhcahaya",
			"alternateName": ["Tujuhcahaya Media", "7C", "Tujuhcahaya.com"],
			"description": siteDescription,
			"publisher": {
				"@id": `${C7_CANONICAL_ORIGIN}/#organization`,
			},
			"inLanguage": ["id-ID", "en-US"],
			"potentialAction": {
				"@type": "SearchAction",
				"target": searchTarget,
				"query-input": "required name=search_term_string",
			},
		},
		{
			"@context": "https://schema.org",
			"@type": ["NewsMediaOrganization", "Organization"],
			"@id": `${C7_CANONICAL_ORIGIN}/#organization`,
			"name": "Tujuhcahaya",
			"alternateName": ["Tujuhcahaya Media"],
			"url": C7_CANONICAL_ORIGIN,
			"logo": {
				"@type": "ImageObject",
				"@id": `${C7_CANONICAL_ORIGIN}/#logo`,
				"url": `${C7_CANONICAL_ORIGIN}/publisher-logo-1000x1000.png`,
				"caption": "Tujuhcahaya Logo",
			},
			"image": `${C7_CANONICAL_ORIGIN}/publisher-logo-1000x1000.png`,
			"description": siteDescription,
			"address": {
				"@type": "PostalAddress",
				"streetAddress": "Jl. Pekunden Timur No.37, RT.004/RW.003, Pekunden",
				"addressLocality": "Semarang Tengah",
				"addressRegion": "Jawa Tengah",
				"postalCode": "50134",
				"addressCountry": "ID",
			},
			"telephone": "+62-811-2909-418",
			"sameAs": [
				"https://www.youtube.com/@tujuhcahaya",
				"https://play.google.com/store/apps/dev?id=7877239077333671206",
			],
			"publishingPrinciples": `${C7_CANONICAL_ORIGIN}/pedoman-media-siber`,
			"actionableFeedbackPolicy": `${C7_CANONICAL_ORIGIN}/tentang-kami`,
			"diversityPolicy": `${C7_CANONICAL_ORIGIN}/redaksi`,
			"ethicsPolicy": `${C7_CANONICAL_ORIGIN}/pedoman-media-siber`,
		},
	];
}

/**
 * Safely serialize data to JSON-LD, escaping angle brackets to prevent </script> injection (XSS)
 */
export function safeJsonLd(data: unknown): string {
	return JSON.stringify(data).replace(/</g, "\\u003c");
}
