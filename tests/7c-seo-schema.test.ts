import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
	build7cArticleJsonLd,
	build7cPersonJsonLd,
	build7cFaqJsonLd,
	build7cHomeJsonLd,
} from "../src/lib/7c-seo-schema.ts";
import { is7cSignificantlyUpdated } from "../src/lib/7c-cms-dates.ts";
import { resolve7cAuthor } from "../src/lib/7c-cms-authors.ts";

describe("is7cSignificantlyUpdated", () => {
	it("returns false when updatedAt is within 24 hours of publishedAt", () => {
		assert.equal(
			is7cSignificantlyUpdated("2026-12-29T08:00:00Z", "2026-12-30T07:59:59Z", 24),
			false,
		);
	});

	it("returns true when updatedAt is strictly > 24 hours after publishedAt", () => {
		assert.equal(
			is7cSignificantlyUpdated("2026-12-28T08:00:00Z", "2026-12-30T10:00:00Z", 24),
			true,
		);
	});

	it("returns false for missing, invalid, or older updatedAt timestamps", () => {
		assert.equal(is7cSignificantlyUpdated("2026-12-30T08:00:00Z", null), false);
		assert.equal(is7cSignificantlyUpdated("2026-12-30T08:00:00Z", "2026-12-29T08:00:00Z"), false);
		assert.equal(is7cSignificantlyUpdated("invalid", "2026-12-30T08:00:00Z"), false);
	});
});

describe("build7cArticleJsonLd", () => {
	it("emits SpeakableSpecification, linked author @id/Person with worksFor, and clean ISO dates", () => {
		const author = resolve7cAuthor("elangelano", "id");
		const ld = build7cArticleJsonLd({
			title: "Cara aktifkan passkey PlayStation di PS5",
			description: "Panduan lengkap aktivasi passkey PlayStation.",
			url: "/cara-aktifkan-passkey-playstation-ps5",
			imageUrl: "https://media.xlocal.id/tujuhcahaya/uploads/test.webp",
			datePublished: "2026-12-28T05:00:00Z",
			dateModified: "2026-12-31T06:00:00Z",
			authorName: author.name,
			authorUrl: author.archiveUrl,
			authorRole: author.role,
			authorImage: author.avatarUrl,
			authorSameAs: ["https://x.com/elangelano"],
			authorExpertise: author.expertise,
			category: "Game",
			tags: ["PlayStation", "PS5"],
			wordCount: 1100,
			locale: "id",
		});

		assert.equal(ld["@type"], "NewsArticle");
		assert.deepEqual(ld.speakable, {
			"@type": "SpeakableSpecification",
			cssSelector: [".article-title", ".article-body > p:first-of-type"],
		});
		assert.equal(ld.author["@id"], "https://www.tujuhcahaya.com/author/elangelano#person");
		assert.equal(ld.author.url, "https://www.tujuhcahaya.com/author/elangelano");
		assert.equal(ld.author.jobTitle, "Redaktur Senior & Teknologi");
		assert.deepEqual(ld.author.sameAs, ["https://x.com/elangelano"]);
		assert.deepEqual(ld.author.worksFor, { "@id": "https://www.tujuhcahaya.com/#organization" });
		assert.equal(ld.datePublished, "2026-12-28T05:00:00.000Z");
		assert.equal(ld.dateModified, "2026-12-31T06:00:00.000Z");
	});

	it("clamps dateModified to datePublished when updatedAt precedes publishedAt", () => {
		const ld = build7cArticleJsonLd({
			title: "Artikel Tes",
			url: "/artikel-tes",
			datePublished: "2026-12-30T10:00:00Z",
			dateModified: "2026-12-29T10:00:00Z",
			authorName: "Redaksi Tujuhcahaya",
		});
		assert.equal(ld.dateModified, ld.datePublished);
	});
});

describe("build7cPersonJsonLd & build7cHomeJsonLd & build7cFaqJsonLd", () => {
	it("links Person @id matching NewsArticle author @id", () => {
		const person = build7cPersonJsonLd({
			name: "Elang Elano",
			role: "Redaktur Senior & Teknologi",
			archiveUrl: "/author/elangelano",
			expertise: ["Teknologi", "AI"],
		});
		assert.equal(person["@id"], "https://www.tujuhcahaya.com/author/elangelano#person");
		assert.deepEqual(person.knowsAbout, ["Teknologi", "AI"]);
		assert.deepEqual(person.worksFor, { "@id": "https://www.tujuhcahaya.com/#organization" });
	});

	it("points Organization actionableFeedbackPolicy to live /about-us and includes social sameAs", () => {
		const [, org] = build7cHomeJsonLd("id");
		assert.equal(org.actionableFeedbackPolicy, "https://www.tujuhcahaya.com/about-us");
		assert.ok(org.sameAs.includes("https://www.instagram.com/tujuhcahayahub"));
		assert.ok(org.sameAs.includes("https://x.com/tujuhcahayahub"));
	});

	it("builds valid FAQPage structured data", () => {
		const faq = build7cFaqJsonLd([
			{ question: "Apa itu passkey?", answer: "Passkey adalah metode login biometrik tanpa password." },
		]);
		assert.equal(faq["@type"], "FAQPage");
		assert.equal(faq.mainEntity.length, 1);
		assert.equal(faq.mainEntity[0]["@type"], "Question");
	});
});
