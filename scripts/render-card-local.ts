// Offline card render from data/raw-save.json; rerun `pnpm codegen` after template edits
//   node --import tsx scripts/render-card-local.ts <b30|x30|fc30|ct30|hisb30|info|song> [out.jpg]
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import type { LevelRecordInfo } from "../src/phi/lib/level-record";
import type { TemplateDefinition } from "../src/server/sdk";

const KIND = process.argv[2] || "b30";
const STYLE = process.env.STYLE || "classic";
const OUT = process.argv[3] || `/tmp/phi-${KIND}-${STYLE}.jpg`;
const LOCAL = resolve(
	process.env.PHI_LOCAL_ASSETS ||
		join(process.cwd(), "../discord-bot/phi-assets"),
);
process.env.PHI_ILL ??= join(LOCAL, "original_ill");

const { createKv } = await import("../src/server/kv");
const { RenderEngine } = await import("../src/server/render/engine");
const { loadFontsFromDir } = await import("../src/server/render/fonts");
const { compileArt } = await import("../src/server/render/html");
const { hydrateCss, mountBytes } = await import("../src/server/vfs");
const { PHI_CSS } = await import("../src/phi/css/bundle");
const { setupPhi } = await import("../src/phi/setup");
const { bootPhiRuntime } = await import("../src/phi/lib/runtime");
const { loadWebConfig } = await import("../src/server/config");
const { assetsDir } = await import("../src/server/paths");
const { cardStyleTemplate, classicCardTemplate, parseCardStyle } = await import(
	"../src/phi/lib/card-styles"
);

const LB_KV = process.env.LB_KV;
const mem = new Map<string, string>(
	LB_KV && existsSync(LB_KV) ? JSON.parse(readFileSync(LB_KV, "utf8")) : [],
);
const { store, db } = createKv({
	label: "mem",
	getRaw: async (k: string) => mem.get(k),
	putRaw: async (k: string, v: string) => {
		mem.set(k, v);
	},
	delRaw: async (k: string) => {
		mem.delete(k);
	},
	listRaw: async (p: string) => [...mem.keys()].filter((k) => k.startsWith(p)),
} as never);

const resources = assetsDir();
const res = resources.replace(/\\/g, "/");
// avatar/ and otherimg/ are gitignored in webui; mount the local copies
for (const dir of ["avatar", "otherimg"]) {
	const src = join(LOCAL, "html", dir);
	if (!existsSync(src)) continue;
	for (const f of readdirSync(src))
		mountBytes(join(resources, "html", dir, f), readFileSync(join(src, f)));
}

// Same wiring as host.ts bootRender, on the in-memory KV
hydrateCss(PHI_CSS);
const engine = new RenderEngine();
const templates = new Map<string, TemplateDefinition>();
const helpers = {
	resources,
	compileArt: (page: string, data: Record<string, unknown>) =>
		compileArt(
			join(resources, "html", page.endsWith(".art") ? page : `${page}.art`),
			{
				...data,
				defaultLayout: `${res}/html/common/layout/default.art`,
				_res_path: `${res}/`,
				_imgPath: data._imgPath ?? `${res}/html/otherimg/`,
			},
		),
};
const app = {
	config: loadWebConfig(),
	db,
	template: (def: TemplateDefinition) => void templates.set(def.id, def),
	fonts: {
		fromDir: async (dir: string, map: never) => {
			for (const f of await loadFontsFromDir(dir, map)) engine.registerFont(f);
		},
	},
};
const rt = bootPhiRuntime(store);
const { catalog } = await setupPhi(app as never, rt);

const { Save } = await import("../src/phi/lib/save");
const { getNotes } = await import("../src/phi/lib/notes");
const { b19Card } = await import("../src/phi/lib/cards");
const { buildUpdateCard } = await import("../src/phi/lib/history");
const { SaveHistory } = await import("../src/phi/lib/save-history");

const locale: "en" | "ja" | "zh" =
	process.env.LOCALE === "zh"
		? "zh"
		: process.env.LOCALE === "ja"
			? "ja"
			: "en";
const style = parseCardStyle(KIND, STYLE);
// Fresh Save per render: getB19 / getBestWithLimit mutate rows
const save = new Save(
	JSON.parse(readFileSync(process.env.SAVE || "data/raw-save.json", "utf8")),
);
const notes = {
	...(await getNotes(db, "local")),
	allowApiUsage: false,
	showTagAnalysis: process.env.TAGS === "1",
	locale,
	cardBackground: process.env.BG || undefined,
	stddevExcludeP3: process.env.SD_NO_P3 === "1",
};

let id: string;
let data: Record<string, unknown>;
if (KIND === "info") {
	// Seed 12 weeks of RKS + data history and two B30 snapshots so the charts have something to draw
	const { infoCard } = await import("../src/phi/lib/cards");
	const empty = process.env.EMPTY_HISTORY === "1";
	const token = "localinfotoken00000000000";
	if (!empty) {
		const now = new Date(save.saveInfo.modifiedAt.iso).getTime();
		const week = 7 * 86_400_000;
		const rksNow = save.saveInfo.summary.rankingScore;
		const money = save.gameProgress?.money || [0, 0, 0, 0, 0];
		await db.set(
			`phi:history:${token}`,
			JSON.stringify({
				version: 3,
				scoreHistory: {},
				rks: Array.from({ length: 12 }, (_, i) => ({
					date: new Date(now - (11 - i) * week).toISOString(),
					value: rksNow - (11 - i) * 0.035 + (i % 3) * 0.004,
				})),
				data: Array.from({ length: 12 }, (_, i) => ({
					date: new Date(now - (11 - i) * week).toISOString(),
					value: [
						money[0],
						Math.max(0, (money[1] ?? 0) - (11 - i) * 37),
						money[2],
						money[3],
						money[4],
					],
				})),
				challengeModeRank: [],
			}),
		);
	}
	data = await infoCard(rt, save, db, "local", catalog, {
		locale,
		notes: notes as never,
		token: empty ? "" : token,
	});
	id = cardStyleTemplate(KIND, style) ?? classicCardTemplate(KIND);
} else if (KIND === "song") {
	const { buildSongCard } = await import("../src/phi/lib/song-card");
	const { parseSongLevel } = await import("../src/server/card-kinds");
	const built = await buildSongCard(
		rt,
		save,
		db,
		catalog,
		{
			chart: process.env.CHART || "Rrharil.TeamGrimoire",
			level: parseSongLevel(process.env.LEVEL),
			locale,
			notes: { ...notes, allowApiUsage: process.env.OFFLINE !== "1" },
		},
		{ budgetMs: Number(process.env.BUDGET) || undefined },
	);
	if ("error" in built) throw new Error(`song card: ${built.error}`);
	id = built.templateId;
	data = { ...built.data, theme: notes.theme || "default", locale };
	const sc = built.data.songCard as { state: unknown };
	console.log("song card state", sc.state, "partial", built.data.renderPartial);
} else if (KIND === "hisb30") {
	// raw-save has no score history: synthesize two entries per chart over 12 days
	const now = new Date(save.saveInfo.modifiedAt.iso).getTime();
	const day = 86_400_000;
	const scoreHistory: Record<string, Record<string, unknown>> = {};
	let n = 0;
	const empty = process.env.EMPTY_HISTORY === "1";
	for (const [sid, rows] of empty
		? []
		: (Object.entries(save.gameRecord) as [
				string,
				(LevelRecordInfo | null)[],
			][])) {
		rows.forEach((rec, lv) => {
			if (!rec || lv > 3) return;
			const level = ["EZ", "HD", "IN", "AT"][lv]!;
			const d = new Date(now - ((n++ * 7919) % 12) * day);
			const prev = [
				Math.max(0, rec.acc - 0.8).toFixed(4),
				Math.max(0, rec.score - 9000),
				new Date(d.getTime() - 20 * day).toISOString(),
				false,
			];
			scoreHistory[sid] ??= {};
			scoreHistory[sid][level] = [
				prev,
				[rec.acc.toFixed(4), rec.score, d.toISOString(), rec.fc],
			];
		});
	}
	const rksNow = save.saveInfo.summary.rankingScore;
	const history = new SaveHistory({
		version: 3,
		scoreHistory,
		rks: Array.from({ length: empty ? 0 : 12 }, (_, i) => ({
			date: new Date(now - (11 - i) * 3 * day).toISOString(),
			value: rksNow - (11 - i) * 0.02,
		})),
		data: [],
		challengeModeRank: [],
	} as never);
	// Like snapshotB30: the current B30 and an older one with 3 other low B27 charts, so "entered / left B30" has data
	const b30 = new Save(
		JSON.parse(readFileSync(process.env.SAVE || "data/raw-save.json", "utf8")),
	).getB19(33);
	const pick = (x: { id: string; rank: string } | undefined) =>
		x ? [{ id: x.id, rank: x.rank }] : [];
	const phi = (b30.phi || []).flatMap(pick);
	const b27 = (b30.b19_list || []).slice(0, 27).flatMap(pick);
	const older = [
		...b27.slice(0, 24),
		...(b30.b19_list || []).slice(27, 30).flatMap(pick),
	];
	const snaps = empty
		? []
		: [
				{ t: now - day, rks: rksNow - 0.0123, phi, b27: older },
				{ t: now, rks: rksNow, phi, b27 },
			];
	id = cardStyleTemplate(KIND, style) ?? classicCardTemplate(KIND);
	data = {
		...(await buildUpdateCard(
			rt,
			save,
			catalog,
			history,
			notes,
			snaps as never,
			{
				locale,
			},
		)),
		theme: notes.theme || "default",
		locale,
		hisb30Snaps: snaps,
	};
} else {
	const avg = process.env.AVG;
	if (avg) {
		// Warm the badges with a long budget so the card's own 2.5 s wait is answered from memory
		const { attachB19AccAvg } = await import("../src/phi/lib/score-avg");
		const warm = new Save(
			JSON.parse(
				readFileSync(process.env.SAVE || "data/raw-save.json", "utf8"),
			),
		).getB19(Number(process.env.COUNT || 33));
		console.log(
			"avg warm-up",
			await attachB19AccAvg(warm as never, {
				avgType: avg,
				db,
				budgetMs: 60_000,
			}),
		);
		Object.assign(notes, { allowApiUsage: true, b30AvgKind: avg });
	}
	id = cardStyleTemplate(KIND, style) ?? classicCardTemplate(KIND);
	data = {
		...(await b19Card(rt, save, db, "local", catalog, {
			nnum: Number(process.env.COUNT || 33),
			mode: KIND as "b30" | "x30" | "fc30" | "ct30",
			locale,
			showTagAnalysis: process.env.TAGS === "1",
			notes,
		})),
		hideRecordStats: process.env.HIDE_STATS === "1",
	};
}
data.cardKind = KIND;
data.cardStyle = style;
if (process.env.TIPS) data.tips = process.env.TIPS;

const def = templates.get(id);
if (!def)
	throw new Error(
		`template ${id} not registered (have: ${[...templates.keys()].join(", ")})`,
	);
if (process.env.DUMP_DATA) {
	writeFileSync(process.env.DUMP_DATA, JSON.stringify(data, null, 1));
}
if (process.env.HTML_OUT) {
	writeFileSync(process.env.HTML_OUT, await def.html(data, helpers));
}
const img = await engine.renderTemplate(def, data, helpers, {
	paintQuality: process.env.QUALITY === "high" ? "high" : "fast",
	badge: process.env.BADGE === "1",
});
writeFileSync(OUT, img.bytes);
console.log(
	`wrote ${OUT} ${img.width}x${img.height} css px, ${img.bytes.length} B`,
	img.timings,
);
if (LB_KV) {
	await new Promise((r) => setTimeout(r, 300)); // background KV writes
	writeFileSync(LB_KV, JSON.stringify([...mem]));
}
process.exit(0); // undici agents / timers keep the loop alive otherwise
