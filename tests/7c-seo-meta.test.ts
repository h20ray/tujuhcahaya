import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { build7cMetaDescription, build7cPageTitle } from "../src/lib/7c-seo-meta.ts";
import { count7cWords, calc7cReadingTime } from "../src/lib/7c-cms-dates.ts";

describe("build7cMetaDescription", () => {
	it("returns short text unchanged after whitespace normalization", () => {
		const input = "  Liputan   singkat tentang perkembangan game indie Indonesia.  ";
		assert.equal(
			build7cMetaDescription(input),
			"Liputan singkat tentang perkembangan game indie Indonesia.",
		);
	});

	it("strips trailing WordPress ellipsis markers ([…], ..., …)", () => {
		assert.equal(
			build7cMetaDescription("Artikel ini membahas sejarah panjang musik elektronik lokal […]"),
			"Artikel ini membahas sejarah panjang musik elektronik lokal",
		);
		assert.equal(
			build7cMetaDescription("Artikel ini membahas sejarah panjang musik elektronik lokal..."),
			"Artikel ini membahas sejarah panjang musik elektronik lokal",
		);
		assert.equal(
			build7cMetaDescription("Artikel ini membahas sejarah panjang musik elektronik lokal …"),
			"Artikel ini membahas sejarah panjang musik elektronik lokal",
		);
	});

	it("cuts long text at the last sentence end before max when > 80 chars", () => {
		const input =
			"Festival musik tahunan di Semarang kembali digelar dengan puluhan penampil lintas generasi dari berbagai kota. " +
			"Penonton memadati area panggung utama sejak sore hari hingga malam penutupan yang meriah sekali.";
		const result = build7cMetaDescription(input, 150);
		assert.equal(
			result,
			"Festival musik tahunan di Semarang kembali digelar dengan puluhan penampil lintas generasi dari berbagai kota.",
		);
		assert.ok(result.length <= 150);
		assert.ok(result.length > 80);
	});

	it("cuts at word boundary with ellipsis when there is no sentence end > 80 chars", () => {
		const input =
			"Pembahasan mendalam mengenai arsitektur audio spasial dan bagaimana studio independen merancang pengalaman bermain yang imersif untuk perangkat generasi baru di seluruh dunia";
		const result = build7cMetaDescription(input, 150);
		assert.ok(result.endsWith("…"));
		assert.ok(result.length <= 150);
		assert.equal(result.includes("seluruh"), false);
	});

	it("ignores early period <= 80 chars and falls back to word boundary", () => {
		const input =
			"Versi 2.0 hadir. Pembaruan besar ini membawa peningkatan performa signifikan serta antarmuka baru yang dirancang khusus untuk kenyamanan pembaca setia Tujuhcahaya setiap hari";
		const result = build7cMetaDescription(input, 150);
		assert.ok(result.endsWith("…"));
		assert.ok(result.length <= 150);
		assert.ok(result.length > 80);
	});
});

describe("build7cPageTitle", () => {
	it("appends brand suffix when combined length fits within 60 chars", () => {
		assert.equal(
			build7cPageTitle("Review Nothing Phone 5a", "Tujuhcahaya", 60),
			"Review Nothing Phone 5a — Tujuhcahaya",
		);
	});

	it("strips upstream | Tujuhcahaya suffix when it would overflow 60 chars", () => {
		const raw = "Kulit gatal saat musim hujan: 4 penyakit yang patut diwaspadai | Tujuhcahaya";
		const res = build7cPageTitle(raw, "Tujuhcahaya", 60);
		assert.equal(res, "Kulit gatal saat musim hujan: 4 penyakit yang patut diwaspadai");
		assert.equal(res.includes("| Tujuhcahaya"), false);
	});

	it("preserves homepage brand-prefixed titles", () => {
		const home = "Tujuhcahaya — Media Independen Game, Teknologi & Musik";
		assert.equal(build7cPageTitle(home, "Tujuhcahaya", 60), home);
	});
});

describe("count7cWords & calc7cReadingTime", () => {
	it("counts words accurately from Portable Text blocks", () => {
		const blocks = [
			{ _type: "block", children: [{ text: "Satu dua tiga empat lima" }] },
			{ _type: "block", children: [{ text: "enam tujuh delapan sembilan sepuluh" }] },
		];
		assert.equal(count7cWords(blocks), 10);
		assert.equal(calc7cReadingTime(blocks), 1);
	});

	it("calculates multi-minute reading time for longer articles", () => {
		const text = Array.from({ length: 600 }, (_, i) => `kata${i}`).join(" ");
		const blocks = [{ _type: "block", children: [{ text }] }];
		assert.equal(count7cWords(blocks), 600);
		assert.equal(calc7cReadingTime(blocks), 3);
	});
});
