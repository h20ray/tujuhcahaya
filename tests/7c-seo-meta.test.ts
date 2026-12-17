import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { build7cMetaDescription } from "../src/lib/7c-seo-meta.ts";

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
