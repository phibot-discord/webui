import assert from "node:assert/strict";
import { createServer, type Server } from "node:http";
import test from "node:test";
import {
	firstPlayBase,
	parseFirstPlayIndex,
	resetFirstPlayForTest,
	songFirstPlays,
} from "./firstplay";

const INDEX = {
	v: 1,
	game: "4.1.0.1",
	plays: [
		{
			id: "distorted-fate",
			song: "DistortedFate.Sakuzyo.0",
			levels: ["EZ", "HD", "IN", "AT"],
			mods: ["DFLevelEffect"],
		},
		{
			id: "rrharil",
			song: "Rrharil.TeamGrimoire.0",
			levels: ["IN"],
			mods: ["001UiChange"],
			options: { backdrop: "black", lead: "x" },
		},
		{
			id: "broken",
			song: "Broken.Nobody.0",
			levels: ["EZ"],
			mods: ["Missing"],
		},
		{ id: "Bad Id", song: "X.Y.0", levels: ["EZ"], mods: ["DFLevelEffect"] },
	],
	mods: {
		DFLevelEffect: {
			file: "firstplay/mods/DFLevelEffect.json",
			v: "0123456789ab",
		},
		"001UiChange": {
			file: "firstplay/mods/001UiChange.json",
			v: "ba9876543210",
		},
		Escape: { file: "../secret.json", v: "0123456789ab" },
	},
};

async function serve(files: Record<string, string>) {
	const server: Server = createServer((req, res) => {
		const body = files[(req.url ?? "").split("?")[0] ?? ""];
		if (body === undefined) {
			res.statusCode = 404;
			res.end();
			return;
		}
		res.end(body);
	});
	await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
	const { port } = server.address() as { port: number };
	return {
		base: `http://127.0.0.1:${port}`,
		close() {
			server.closeAllConnections();
			server.close();
		},
	};
}

async function withEnv<T>(
	vars: Record<string, string>,
	run: () => Promise<T>,
): Promise<T> {
	const env = { ...process.env };
	Object.assign(process.env, vars);
	resetFirstPlayForTest();
	try {
		return await run();
	} finally {
		process.env = env;
		resetFirstPlayForTest();
	}
}

test("the index keeps whole plays only, with their mod files", () => {
	const plays = parseFirstPlayIndex(INDEX) ?? [];
	assert.deepEqual(
		plays.map((p) => p.play.id),
		["distorted-fate", "rrharil"],
	);
	assert.deepEqual(plays[0]?.mods, [
		{
			name: "DFLevelEffect",
			file: "firstplay/mods/DFLevelEffect.json",
			v: "0123456789ab",
		},
	]);
	assert.deepEqual(plays[1]?.play.options, { backdrop: "black" });
	assert.equal(parseFirstPlayIndex({ v: 2, plays: [] }), undefined);
	assert.equal(parseFirstPlayIndex(null), undefined);
});

test("a base override gains a slash, and one that is not a URL is ignored", () => {
	assert.equal(
		firstPlayBase({ FIRSTPLAY_BASE: "http://localhost:8788" }),
		"http://localhost:8788/",
	);
	assert.equal(firstPlayBase({ FIRSTPLAY_BASE: "not a url" }), "");
});

test("a song page gets the plays of its song from the override base", async () => {
	const server = await serve({
		"/firstplay/index.json": JSON.stringify(INDEX),
	});
	try {
		await withEnv({ FIRSTPLAY_BASE: server.base }, async () => {
			const got = await songFirstPlays("DistortedFate.Sakuzyo");
			assert.equal(got.length, 1);
			assert.equal(got[0]?.base, `${server.base}/`);
			assert.equal(got[0]?.play.id, "distorted-fate");
			assert.deepEqual(await songFirstPlays("Glaciaxion.SunsetRay"), []);
		});
	} finally {
		server.close();
	}
});

test("a missing or broken index hides the feature", async () => {
	const server = await serve({ "/firstplay/index.json": "{not json" });
	try {
		await withEnv({ FIRSTPLAY_BASE: server.base }, async () => {
			assert.deepEqual(await songFirstPlays("DistortedFate.Sakuzyo"), []);
		});
	} finally {
		server.close();
	}
	const empty = await serve({});
	try {
		await withEnv({ FIRSTPLAY_BASE: empty.base }, async () => {
			assert.deepEqual(await songFirstPlays("DistortedFate.Sakuzyo"), []);
		});
		await withEnv(
			{ CLOUDFLARE_R2_PUBLIC_BASE: empty.base, CLOUDFLARE_R2_BUCKET: "off" },
			async () => {
				assert.deepEqual(await songFirstPlays("DistortedFate.Sakuzyo"), []);
			},
		);
	} finally {
		empty.close();
	}
});
