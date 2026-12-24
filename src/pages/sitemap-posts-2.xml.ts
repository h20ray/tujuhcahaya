import type { APIRoute } from "astro";
import { generate7cPostsSitemap } from "../lib/7c-feeds";

export const GET: APIRoute = async ({ site }) => {
	const siteUrl = site?.toString().replace(/\/$/, "") || "https://www.tujuhcahaya.com";
	// Chunk 2: posts 10,501+
	const xml = generate7cPostsSitemap(siteUrl, 10500, 20000);

	return new Response(xml, {
		headers: {
			"Content-Type": "application/xml; charset=utf-8",
			"Cache-Control": "public, max-age=3600, s-maxage=3600",
		},
	});
};
