import { describe, expect, test } from "bun:test";

import { buildGarden } from "./buildGarden";

import type { ProductLogo, PublicCatalog } from "@omnidotdev/providers/catalog";

/**
 * Guards the catalog -> garden transform. The visibility contract (launched or
 * coming-soon only) and the realm-less META bucket are the parts that have
 * regressed before.
 */
const ASSETS = "https://catalog-assets.fractalusercontent.com/logos";

const logoKit = (id: string, { svg = true } = {}): ProductLogo => ({
	version: "abc123",
	...(svg ? { svg: `${ASSETS}/${id}/abc123/mark.svg` } : {}),
	png: {
		"64": `${ASSETS}/${id}/abc123/mark-64.png`,
		"128": `${ASSETS}/${id}/abc123/mark-128.png`,
		"256": `${ASSETS}/${id}/abc123/mark-256.png`,
		"512": `${ASSETS}/${id}/abc123/mark-512.png`,
	},
	favicon: `${ASSETS}/${id}/abc123/favicon.ico`,
	appleTouchIcon: `${ASSETS}/${id}/abc123/apple-touch-icon.png`,
	pwa: {
		"192": `${ASSETS}/${id}/abc123/pwa-192.png`,
		"512": `${ASSETS}/${id}/abc123/pwa-512.png`,
	},
});

const sample: PublicCatalog = {
	realms: [
		{ slug: "core", name: "Core", icon: "🧱", tagline: "The foundation" },
	],
	products: [
		{
			id: "runa",
			name: "Runa",
			icon: "🏃",
			logo: logoKit("runa"),
			realm: "core",
			releaseDate: "2025-12-21",
			status: "active",
			docsUrl: "/products/runa",
			deploymentMethods: [],
		},
		{
			id: "orin",
			name: "Orin",
			icon: "🔮",
			realm: null,
			status: "coming_soon",
			docsUrl: "/orin",
			deploymentMethods: [],
		},
		{
			// Raster-only master: no vector mark in the kit
			id: "charm",
			name: "Charm",
			icon: "🍀",
			logo: logoKit("charm", { svg: false }),
			realm: "core",
			releaseDate: "2026-01-01",
			status: "active",
			deploymentMethods: [],
		},
		{
			// Public but not launched and not teased -> must stay hidden
			id: "secret",
			name: "Secret",
			realm: "core",
			status: "active",
			deploymentMethods: [],
		},
	],
	bundles: [],
	connections: [
		{
			id: "orin-runa",
			source: "orin",
			target: "runa",
			relations: ["integrates-with"],
		},
		{
			// References the hidden product -> edge must drop out
			id: "secret-runa",
			source: "secret",
			target: "runa",
			relations: [],
		},
	],
};

describe("buildGarden", () => {
	const garden = buildGarden(sample);
	const sprouts = (garden.subgardens ?? []).flatMap((s) => s.sprouts ?? []);
	const names = sprouts.map((s) => s.name);

	test("includes launched and coming-soon products, hides the rest", () => {
		expect(names).toContain("Runa");
		expect(names).toContain("Orin");
		expect(names).not.toContain("Secret");
	});

	test("teases coming-soon products with the coming_soon flag", () => {
		const orin = sprouts.find((s) => s.name === "Orin");
		expect(orin?.coming_soon).toBe(true);
		expect(orin?.release_date).toBe("");
	});

	test("groups realm-less products under a META subgarden", () => {
		const meta = garden.subgardens?.find((s) => s.name === "META");
		expect(meta?.sprouts?.map((s) => s.name)).toContain("Orin");
	});

	test("resolves relative docs URLs to absolute https links", () => {
		const runa = sprouts.find((s) => s.name === "Runa");
		expect(runa?.docs_url).toBe("https://docs.omni.dev/products/runa");
	});

	test("keeps only edges between visible products", () => {
		// orin -> runa survives; secret -> runa drops with the hidden product
		expect(garden.edges).toHaveLength(1);
		expect(garden.edges?.[0]).toMatchObject({
			source: "Orin",
			target: "Runa",
			relations: ["integrates-with"],
		});
	});

	test("uses the catalog logo, preferring the vector mark", () => {
		const runa = sprouts.find((s) => s.name === "Runa");
		expect(runa?.logo).toBe(`${ASSETS}/runa/abc123/mark.svg`);
	});

	test("falls back to the 128px PNG for a raster-only logo", () => {
		const charm = sprouts.find((s) => s.name === "Charm");
		expect(charm?.logo).toBe(`${ASSETS}/charm/abc123/mark-128.png`);
	});

	test("falls back to the catalog emoji when a product has no logo", () => {
		const orin = sprouts.find((s) => s.name === "Orin");
		expect(orin?.logo).toBe("🔮");
	});

	test("carries the catalog emoji as the icon for a failed logo image", () => {
		const runa = sprouts.find((s) => s.name === "Runa");
		expect(runa?.icon).toBe("🏃");
	});
});
