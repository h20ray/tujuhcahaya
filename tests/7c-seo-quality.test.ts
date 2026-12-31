import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
	is7cCorruptedTitle,
	is7cAutopilotHexPost,
	is7cMissingOrBrokenImage,
	count7cRawPortableTextWords,
	evaluate7cPostIndexability,
	is7cNoindexCategory,
	is7cSitemapEligibleCategory,
} from "../src/lib/7c-seo-quality.ts";
import { c7PortableToHtml } from "../src/lib/7c-portable-html.ts";

const makeLongContent = (words = 450) =>
	JSON.stringify([
		{
			_type: "block",
			style: "normal",
			children: [{ text: Array.from({ length: words }, (_, i) => `kata${i}`).join(" ") }],
		},
	]);

describe("is7cCorruptedTitle", () => {
	it("flags raw HTML tags, SAFETY refusals, prompt leaks, and newlines", () => {
		assert.equal(is7cCorruptedTitle("SAFETY"), true);
		assert.equal(is7cCorruptedTitle("<p><strong>Musik Update: Santana</strong></p>"), true);
		assert.equal(is7cCorruptedTitle("Berikut adalah satu pilihan judul:\nOpsi A"), true);
		assert.equal(is7cCorruptedTitle('json\n{"rewritten_titles": ["x"]}'), true);
		assert.equal(is7cCorruptedTitle("Here are the best options following all instructions"), true);
		assert.equal(is7cCorruptedTitle("Final Answer: Health Album Review"), true);
	});

	it("allows clean editorial titles", () => {
		assert.equal(is7cCorruptedTitle("Harga PS6 diprediksi disubsidi Sony menurut analis Omdia"), false);
		assert.equal(is7cCorruptedTitle("Bolehkah folder AppData di Windows dihapus?"), false);
	});
});

describe("is7cAutopilotHexPost", () => {
	it("detects autopilot_v2 hex-suffix slugs and /uploads/autopilot/ images", () => {
		assert.equal(is7cAutopilotHexPost("amerika-serikat-salip-jerman-22aeb6aa"), true);
		assert.equal(is7cAutopilotHexPost("samsung-kamera-d166cd43"), true);
		assert.equal(is7cAutopilotHexPost("amerika-serikat-geser-jerman-59454076"), true);
		assert.equal(
			is7cAutopilotHexPost("normal-slug", '{"url":"https://media.xlocal.id/tujuhcahaya/uploads/autopilot/a.webp"}'),
			true,
		);
	});

	it("never false-positives legitimate words, years, or YYYYMMDD dates", () => {
		assert.equal(is7cAutopilotHexPost("best-rock-albums-of-the-decade"), false);
		assert.equal(is7cAutopilotHexPost("arsitektur-modern-dan-facade"), false);
		assert.equal(is7cAutopilotHexPost("diskon-boxing-day-2026-pc-gaming"), false);
		assert.equal(is7cAutopilotHexPost("huawei-nova-17-se-10000mah"), false);
		assert.equal(is7cAutopilotHexPost("rilis-update-20261231"), false);
	});
});

describe("is7cMissingOrBrokenImage", () => {
	it("flags null, empty, .svg+xml, and ;charset= broken MIME images", () => {
		assert.equal(is7cMissingOrBrokenImage(null), true);
		assert.equal(is7cMissingOrBrokenImage(""), true);
		assert.equal(is7cMissingOrBrokenImage('{"url":"https://media.xlocal.id/x.svg.svg+xml"}'), true);
		assert.equal(is7cMissingOrBrokenImage('{"url":"https://media.xlocal.id/x.jpeg;charset=UTF-8"}'), true);
	});

	it("accepts valid WebP/JPEG/AVIF featured images", () => {
		assert.equal(
			is7cMissingOrBrokenImage('{"url":"https://media.xlocal.id/tujuhcahaya/uploads/editorial/2026/12/test.webp"}'),
			false,
		);
	});
});

describe("evaluate7cPostIndexability", () => {
	const goodImg = '{"url":"https://media.xlocal.id/tujuhcahaya/uploads/editorial/2026/12/ok.webp"}';

	it("marks clean >=300w articles with valid featured images as indexable & sitemap-eligible", () => {
		const res = evaluate7cPostIndexability({
			title: "Cara aktifkan passkey PlayStation di PS5",
			slug: "cara-aktifkan-passkey-playstation-ps5",
			content: makeLongContent(480),
			featuredImage: goodImg,
		});
		assert.deepEqual(res, { indexable: true, sitemapEligible: true });
	});

	it("marks thin stubs (<300w), corrupted titles, and autopilot hex posts as non-indexable", () => {
		assert.equal(
			evaluate7cPostIndexability({
				title: "Artikel pendek",
				slug: "artikel-pendek",
				content: makeLongContent(120),
				featuredImage: goodImg,
			}).indexable,
			false,
		);
		assert.equal(
			evaluate7cPostIndexability({
				title: "SAFETY",
				slug: "safety-2",
				content: makeLongContent(500),
				featuredImage: goodImg,
			}).indexable,
			false,
		);
		assert.equal(
			evaluate7cPostIndexability({
				title: "Berita normal",
				slug: "berita-normal-d166cd43",
				content: makeLongContent(500),
				featuredImage: goodImg,
			}).indexable,
			false,
		);
	});

	it("excludes missing/broken image articles from sitemaps while keeping valid prose indexable", () => {
		const res = evaluate7cPostIndexability({
			title: "Esai musik rock klasik yang panjang dan valid",
			slug: "esai-musik-rock-klasik",
			content: makeLongContent(620),
			featuredImage: null,
		});
		assert.equal(res.indexable, true);
		assert.equal(res.sitemapEligible, false);
		assert.equal(res.reason, "missing_or_broken_image");
	});

	it("counts words cleanly from JSON string or array", () => {
		assert.equal(count7cRawPortableTextWords(makeLongContent(350)), 350);
	});

	it("supports SQL byte-ceiling fast-path (wordCount provided, content null) while still enforcing title/slug/image guards", () => {
		assert.equal(
			evaluate7cPostIndexability({
				title: "Artikel besar normal",
				slug: "artikel-besar-normal",
				content: null,
				wordCount: 300,
				featuredImage: goodImg,
			}).sitemapEligible,
			true,
		);
		assert.equal(
			evaluate7cPostIndexability({
				title: "SAFETY",
				slug: "safety-large",
				content: null,
				wordCount: 300,
				featuredImage: goodImg,
			}).sitemapEligible,
			false,
		);
		assert.equal(
			evaluate7cPostIndexability({
				title: "Artikel besar tanpa gambar",
				slug: "artikel-besar-tanpa-gambar",
				content: null,
				wordCount: 300,
				featuredImage: null,
			}).sitemapEligible,
			false,
		);
	});
});

describe("category hygiene & flat-src RSS rendering", () => {
	it("noindexes junk categories and enforces >=20 post threshold for taxonomies sitemap", () => {
		assert.equal(is7cNoindexCategory("uncategorized"), true);
		assert.equal(is7cNoindexCategory("advertorial"), true);
		assert.equal(is7cNoindexCategory("editorial"), true);
		assert.equal(is7cNoindexCategory("game"), false);
		assert.equal(is7cNoindexCategory("opini"), false);

		assert.equal(is7cSitemapEligibleCategory("game", 4516), true);
		assert.equal(is7cSitemapEligibleCategory("gadgets", 24), true);
		assert.equal(is7cSitemapEligibleCategory("opini", 25), true);
		assert.equal(is7cSitemapEligibleCategory("hype", 12), false);
		assert.equal(is7cSitemapEligibleCategory("relationshit", 13), false);
		assert.equal(is7cSitemapEligibleCategory("uncategorized", 50), false);
	});

	it("renders flat src Portable Text image blocks inside RSS HTML", () => {
		const html = c7PortableToHtml(
			JSON.stringify([
				{
					_type: "image",
					src: "https://media.xlocal.id/tujuhcahaya/uploads/editorial/2026/12/ps6-in1.webp",
					alt: "Ilustrasi PS6",
					caption: "Foto: Sony",
					width: 1600,
					height: 900,
				},
			]),
			"https://www.tujuhcahaya.com",
		);
		assert.ok(html.includes('src="https://media.xlocal.id/tujuhcahaya/uploads/editorial/2026/12/ps6-in1.webp"'));
		assert.ok(html.includes('width="1600" height="900"'));
		assert.ok(html.includes("<figcaption>Foto: Sony</figcaption>"));
	});
});
