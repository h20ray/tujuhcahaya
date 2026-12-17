import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { validate7cFeaturedImage } from "../src/lib/7c-editorial-guard.ts";

const NOW = new Date("2026-12-17T12:00:00Z");
const daysAgo = (n: number) => new Date(NOW.getTime() - n * 24 * 60 * 60 * 1000).toISOString();
const IMG = "https://media.xlocal.id/tujuhcahaya/uploads/2026/12/kabut-asap.webp";

describe("validate7cFeaturedImage", () => {
	it("rejects pipeline template images", () => {
		const errors = validate7cFeaturedImage(
			"https://media.xlocal.id/tujuhcahaya/uploads/rewrite-this-title-People-return-from-home-during-Eid-al-Fitr.webp",
		);
		assert.equal(errors.length, 1);
	});

	it("rejects an image another post used in the last 30 days", () => {
		const errors = validate7cFeaturedImage(IMG, [{ url: IMG, publishedAt: daysAgo(3), slug: "lain" }], { now: NOW });
		assert.equal(errors.length, 1);
	});

	it("allows an image last used more than 30 days ago", () => {
		const errors = validate7cFeaturedImage(IMG, [{ url: IMG, publishedAt: daysAgo(45), slug: "lama" }], { now: NOW });
		assert.deepEqual(errors, []);
	});

	it("does not count the post being saved against itself", () => {
		const errors = validate7cFeaturedImage(IMG, [{ url: IMG, publishedAt: daysAgo(1), slug: "ini" }], {
			now: NOW,
			currentSlug: "ini",
		});
		assert.deepEqual(errors, []);
	});

	it("passes a post with no featured image", () => {
		assert.deepEqual(validate7cFeaturedImage(null, [{ url: IMG }]), []);
	});
});
