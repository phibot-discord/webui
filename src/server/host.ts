import { join } from "node:path";
import { OG_SIZE } from "@/lib/og";
import type { Catalog } from "@/phi/lib/catalog";
import { loadWebConfig } from "./config";
import { type DataHost, getDataHost } from "./data-host";
import { logger } from "./logger";
import { assetsDir } from "./paths";
import {
	OG_PAGE_TEMPLATE,
	type OgPageData,
	ogPageHtml,
} from "./render/og-page";
import {
	type AchievementsSnap,
	achievementsSnapHtml,
	type ProgressSnap,
	progressSnapHtml,
	SNAP_ACHIEVEMENTS,
	SNAP_PROGRESS,
	SNAP_SUITS,
	SNAP_TARGETS,
	SNAP_TYPE,
	SNAP_W,
	SNAP_WRAPPED,
	type SuitsSnap,
	suitsSnapHtml,
	type TargetsSnap,
	type TypeSnap,
	targetsSnapHtml,
	typeSnapHtml,
	type WrappedSnap,
	wrappedSnapHtml,
} from "./render/snapshot";
import {
	type App,
	defineTemplate,
	type RenderEncoding,
	type RenderedImage,
	type TemplateDefinition,
} from "./sdk";

type RenderOpts = {
	heightKey?: string;
	height?: number;
	encoding?: RenderEncoding;
	alternates?: RenderEncoding[];
	signal?: AbortSignal;
	badge?: boolean | string;
};

export type WebHost = DataHost & {
	catalog: Catalog;
	render: (
		id: string,
		data?: Record<string, unknown>,
		opts?: RenderOpts,
	) => Promise<RenderedImage>;
};

type GlobalHost = typeof globalThis & {
	__phiWebHost?: Promise<WebHost>;
};

export async function getHost(): Promise<WebHost> {
	const g = globalThis as GlobalHost;
	if (!g.__phiWebHost) {
		g.__phiWebHost = bootRender().catch((err) => {
			g.__phiWebHost = undefined;
			throw err;
		});
	}
	return g.__phiWebHost;
}

async function bootRender(): Promise<WebHost> {
	const data = await getDataHost();
	const [
		{ RenderEngine },
		{ loadFontsFromDir },
		{ compileArt },
		{ hydrateCss },
		{ PHI_CSS },
		{ setupPhi },
	] = await Promise.all([
		import("./render/engine"),
		import("./render/fonts"),
		import("./render/html"),
		import("./vfs"),
		import("@/phi/css/bundle"),
		import("@/phi/setup"),
	]);

	const config = loadWebConfig();
	const resources = assetsDir();
	hydrateCss(PHI_CSS);
	const engine = new RenderEngine();
	const templates = new Map<string, TemplateDefinition>();

	const res = resources.replace(/\\/g, "/");
	const helpers = {
		resources,
		compileArt: (page: string, data: Record<string, unknown>) => {
			const file = page.endsWith(".art")
				? join(resources, "html", page)
				: join(resources, "html", `${page}.art`);
			return compileArt(file, {
				...data,
				defaultLayout: `${res}/html/common/layout/default.art`,
				_res_path: `${res}/`,
				_imgPath: data._imgPath ?? `${res}/html/otherimg/`,
			});
		},
	};

	const render = async (
		id: string,
		data: Record<string, unknown> = {},
		opts: RenderOpts = {},
	) => {
		const def = templates.get(id);
		if (!def) throw new Error(`unknown template: ${id}`);
		return engine.renderTemplate(def, data, helpers, opts);
	};

	const app: App = {
		config,
		db: data.db,
		template: (def) => {
			templates.set(def.id, def);
		},
		fonts: {
			fromDir: async (dir, map) => {
				for (const f of await loadFontsFromDir(dir, map))
					engine.registerFont(f);
				// Decode the fonts during boot and data loading, not inside the first render
				engine.warmFonts().catch((err) => {
					logger.error(
						`font registration failed: ${err instanceof Error ? err.message : err}`,
					);
				});
			},
		},
	};

	const { catalog } = await setupPhi(app, data.rt);
	app.template(
		defineTemplate({
			id: OG_PAGE_TEMPLATE,
			...OG_SIZE,
			format: "jpeg",
			quality: 86,
			maxRatio: 1,
			html: (raw) => ogPageHtml(raw as OgPageData),
		}),
	);

	app.template(
		defineTemplate({
			id: SNAP_PROGRESS,
			width: SNAP_W,
			format: "png",
			html: (raw) => progressSnapHtml(raw as ProgressSnap),
		}),
	);
	app.template(
		defineTemplate({
			id: SNAP_TARGETS,
			width: SNAP_W,
			format: "png",
			html: (raw) => targetsSnapHtml(raw as TargetsSnap),
		}),
	);
	app.template(
		defineTemplate({
			id: SNAP_WRAPPED,
			width: SNAP_W,
			format: "png",
			html: (raw) => wrappedSnapHtml(raw as WrappedSnap),
		}),
	);
	app.template(
		defineTemplate({
			id: SNAP_TYPE,
			width: SNAP_W,
			format: "png",
			html: (raw) => typeSnapHtml(raw as TypeSnap),
		}),
	);
	app.template(
		defineTemplate({
			id: SNAP_SUITS,
			width: SNAP_W,
			format: "png",
			html: (raw) => suitsSnapHtml(raw as SuitsSnap),
		}),
	);
	app.template(
		defineTemplate({
			id: SNAP_ACHIEVEMENTS,
			width: SNAP_W,
			format: "png",
			html: (raw) => achievementsSnapHtml(raw as AchievementsSnap),
		}),
	);

	return { ...data, catalog, render };
}
