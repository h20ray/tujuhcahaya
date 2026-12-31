import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
	slugify7cHeading,
	extract7cBlockText,
	extract7cHeadings,
	annotate7cPortableTextHeadings,
	split7cPortableTextAtMidpoint,
	extract7cFaqsFromPortableText,
	enhance7cHtmlBlock,
} from "../src/lib/7c-portable-text.ts";

describe("slugify7cHeading", () => {
	it("creates clean deterministic ASCII slugs from Indonesian headings", () => {
		assert.equal(
			slugify7cHeading("Mengapa kulit lebih mudah gatal saat musim hujan?"),
			"mengapa-kulit-lebih-mudah-gatal-saat-musim-hujan",
		);
	});

	it("strips accents/diacritics and collapses repeated punctuation", () => {
		assert.equal(slugify7cHeading("Café & Résumé — 2026!"), "cafe-resume-2026");
	});

	it("truncates long headings cleanly on word boundary within 72 chars", () => {
		const slug = slugify7cHeading(
			"Perbandingan mendalam performa prosesor generasi terbaru untuk gamer kompetitif dan kreator konten profesional",
		);
		assert.ok(slug.length <= 72);
		assert.equal(slug.endsWith("-"), false);
	});

	it("falls back to 'bagian' when heading has no alphanumeric characters", () => {
		assert.equal(slugify7cHeading("!!! — ???"), "bagian");
	});
});

describe("extract7cHeadings & annotate7cPortableTextHeadings", () => {
	const sampleBlocks = [
		{ _type: "block", style: "normal", children: [{ text: "Paragraf pembuka." }] },
		{ _type: "block", style: "h1", children: [{ text: "Judul Utama Salah Level" }] },
		{ _type: "block", style: "h2", children: [{ text: "Spesifikasi" }] },
		{ _type: "block", style: "h3", children: [{ text: "Layar dan Baterai" }] },
		{ _type: "block", style: "h2", children: [{ text: "Spesifikasi" }] },
		{ _type: "block", style: "h2", listItem: "bullet", children: [{ text: "List item bukan heading" }] },
		{ _type: "image", _key: "img1", asset: { _ref: "abc" } },
	];

	it("demotes h1 to level 2, deduplicates repeated heading IDs, and ignores list items", () => {
		const headings = extract7cHeadings(sampleBlocks);
		assert.deepEqual(headings, [
			{ id: "judul-utama-salah-level", text: "Judul Utama Salah Level", level: 2 },
			{ id: "spesifikasi", text: "Spesifikasi", level: 2 },
			{ id: "layar-dan-baterai", text: "Layar dan Baterai", level: 3 },
			{ id: "spesifikasi-2", text: "Spesifikasi", level: 2 },
		]);
	});

	it("annotates cloned blocks with c7HeadingId and image fallbackAlt without mutating originals", () => {
		const { value } = annotate7cPortableTextHeadings(sampleBlocks, "Judul Artikel");
		assert.equal((sampleBlocks[2] as Record<string, unknown>).c7HeadingId, undefined);
		assert.equal((value[1] as Record<string, unknown>).c7HeadingId, "judul-utama-salah-level");
		assert.equal((value[2] as Record<string, unknown>).c7HeadingId, "spesifikasi");
		assert.equal((value[4] as Record<string, unknown>).c7HeadingId, "spesifikasi-2");
		assert.equal((value[6] as Record<string, unknown>).c7FallbackAlt, "Judul Artikel");
	});

	it("extracts headings and injects unique IDs inside non-isolated htmlBlock nodes", () => {
		const blocks = [
			{ _type: "block", style: "h2", children: [{ text: "Ringkasan" }] },
			{
				_type: "htmlBlock",
				html: "<h1>Ringkasan</h1><h3>Detail Harga</h3>",
				isolated: false,
			},
		];
		const { value, headings } = annotate7cPortableTextHeadings(blocks);
		assert.deepEqual(headings, [
			{ id: "ringkasan", text: "Ringkasan", level: 2 },
			{ id: "ringkasan-2", text: "Ringkasan", level: 2 },
			{ id: "detail-harga", text: "Detail Harga", level: 3 },
		]);
		const htmlOut = String((value[1] as { html: string }).html);
		assert.ok(htmlOut.includes('<h2 id="ringkasan-2">Ringkasan</h2>'));
		assert.ok(htmlOut.includes('<h3 id="detail-harga">Detail Harga</h3>'));
	});

	it("extract7cBlockText joins multiple spans cleanly", () => {
		assert.equal(
			extract7cBlockText({ children: [{ text: "Halo  " }, { text: "dunia " }, { text: "7C" }] }),
			"Halo dunia 7C",
		);
	});
});

describe("split7cPortableTextAtMidpoint", () => {
	const makePara = (i: number) => ({
		_type: "block",
		style: "normal",
		children: [
			{
				text: `Paragraf ke-${i} ini berisi penjelasan editorial yang cukup panjang agar layak dijadikan titik jeda.`,
			},
		],
	});

	it("returns null for short articles below minBlocks", () => {
		const short = Array.from({ length: 5 }, (_, i) => makePara(i));
		assert.equal(split7cPortableTextAtMidpoint(short, 8), null);
	});

	it("splits substantial articles cleanly between standalone normal paragraphs", () => {
		const long = Array.from({ length: 10 }, (_, i) => makePara(i));
		const split = split7cPortableTextAtMidpoint(long, 8);
		assert.ok(split !== null);
		assert.equal(split.before.length + split.after.length, 10);
		assert.ok(split.before.length >= 3 && split.after.length >= 2);
	});

	it("never splits right before a list item or blockquote", () => {
		const blocks = [
			makePara(0),
			makePara(1),
			makePara(2),
			makePara(3),
			makePara(4),
			{ _type: "block", style: "normal", listItem: "bullet", children: [{ text: "Poin satu" }] },
			{ _type: "block", style: "normal", listItem: "bullet", children: [{ text: "Poin dua" }] },
			makePara(7),
			makePara(8),
			makePara(9),
		];
		const split = split7cPortableTextAtMidpoint(blocks, 8);
		assert.ok(split !== null);
		const firstAfter = split.after[0] as Record<string, unknown>;
		assert.equal(firstAfter.listItem, undefined);
		assert.notEqual(firstAfter.style, "blockquote");
	});
});

describe("extract7cFaqsFromPortableText", () => {
	it("extracts Q&A pairs from an explicit FAQ heading section", () => {
		const blocks = [
			{ _type: "block", style: "h2", children: [{ text: "Latar Belakang" }] },
			{ _type: "block", style: "h3", children: [{ text: "Apakah ini bukan FAQ?" }] },
			{ _type: "block", style: "normal", children: [{ text: "Ini bagian biasa, tidak boleh dianggap FAQ." }] },
			{ _type: "block", style: "h2", children: [{ text: "FAQ seputar passkey PlayStation" }] },
			{ _type: "block", style: "h3", children: [{ text: "Apakah passkey menggantikan 2FA di PS5?" }] },
			{
				_type: "block",
				style: "normal",
				children: [{ text: "Ya, aktivasi passkey menonaktifkan verifikasi dua langkah berbasis password." }],
			},
			{ _type: "block", style: "h3", children: [{ text: "Bagaimana jika HP yang menyimpan passkey hilang?" }] },
			{
				_type: "block",
				style: "normal",
				children: [{ text: "Pengguna dapat memulihkan akun lewat email terdaftar atau passkey cadangan di perangkat lain." }],
			},
			{ _type: "block", style: "h2", children: [{ text: "Penutup" }] },
			{ _type: "block", style: "h3", children: [{ text: "Sudah di luar FAQ?" }] },
			{ _type: "block", style: "normal", children: [{ text: "Bagian ini juga tidak boleh ikut terekstrak." }] },
		];

		const faqs = extract7cFaqsFromPortableText(blocks);
		assert.equal(faqs.length, 2);
		assert.equal(faqs[0].question, "Apakah passkey menggantikan 2FA di PS5?");
		assert.ok(faqs[0].answer.includes("menonaktifkan verifikasi dua langkah"));
		assert.equal(faqs[1].question, "Bagaimana jika HP yang menyimpan passkey hilang?");
	});

	it("extracts items from explicit faq Portable Text blocks", () => {
		const blocks = [
			{
				_type: "faq",
				items: [
					{
						question: "Berapa harga resmi konsol ini di Indonesia?",
						answer: "Harga resminya belum diumumkan oleh distributor lokal hingga akhir tahun 2026.",
					},
				],
			},
		];
		const faqs = extract7cFaqsFromPortableText(blocks);
		assert.equal(faqs.length, 1);
		assert.equal(faqs[0].question, "Berapa harga resmi konsol ini di Indonesia?");
	});
});

describe("enhance7cHtmlBlock", () => {
	it("wraps raw tables in mobile scroll container, demotes h1, and enforces lazy+alt on images", () => {
		const raw =
			'<h1>Judul</h1><table><thead><tr><th>Spec</th></tr></thead><tbody><tr><td>OK</td></tr></tbody></table><img src="https://media.xlocal.id/a.webp" alt="">';
		const out = enhance7cHtmlBlock(raw, "Ilustrasi PS6");
		assert.ok(out.includes("<h2>Judul</h2>"));
		assert.ok(out.includes('<div class="c7-table-scroll"><table>'));
		assert.ok(out.includes('loading="lazy"'));
		assert.ok(out.includes('alt="Ilustrasi PS6"'));
	});

	it("does not double-wrap already wrapped tables", () => {
		const wrapped = '<div class="c7-table-scroll"><table><tr><td>1</td></tr></table></div>';
		const out = enhance7cHtmlBlock(wrapped);
		assert.equal(out.match(/c7-table-scroll/g)?.length, 1);
	});
});
