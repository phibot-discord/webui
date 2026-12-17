import assert from "node:assert/strict";
import http from "node:http";
import type { AddressInfo } from "node:net";
import test from "node:test";
import type { ScoreAvgSong } from "./score-avg";

test("a refresh warms the averages the next card needs, and only for players who show them", async () => {
	let hits = 0;
	const server = http.createServer((req, res) => {
		hits++;
		const chunks: Buffer[] = [];
		req.on("data", (chunk: Buffer) => chunks.push(chunk));
		req.on("end", () => {
			const { songIds } = JSON.parse(Buffer.concat(chunks).toString()) as {
				songIds: string[];
			};
			res.writeHead(200, { "Content-Type": "application/json" });
			res.end(
				JSON.stringify({
					data: Object.fromEntries(
						songIds.map((id) => [id, { IN: { accAvg: 98.5, count: 9 } }]),
					),
				}),
			);
		});
	});
	await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
	const { port } = server.address() as AddressInfo;
	process.env.PHI_CHART_TAG_API = `http://127.0.0.1:${port}`;
	const { attachB19AccAvg, resetScoreAvgMemForTest, warmB30Averages } =
		await import("./score-avg");
	const kv = new Map<string, string>([
		["phi:notes:private", JSON.stringify({ allowApiUsage: false })],
		["phi:notes:ranked", JSON.stringify({ b30AvgKind: "rank" })],
	]);
	const db = {
		get: async (key: string) => kv.get(key),
		set: async (key: string, value: string) => {
			kv.set(key, value);
		},
	} as never;
	const b30 = () => ({
		phi: [],
		b19_list: [{ id: "A.0", rank: "IN", acc: 98 }] as ScoreAvgSong[],
		com_rks: 15.12,
	});
	const save = { getB19: b30 } as never;
	try {
		await warmB30Averages(db, "private", save);
		await warmB30Averages(db, "ranked", save);
		assert.equal(hits, 0);

		await warmB30Averages(db, "player", save);
		await new Promise((resolve) => setImmediate(resolve));
		assert.equal(hits, 1);

		resetScoreAvgMemForTest();
		const card = b30();
		assert.deepEqual(await attachB19AccAvg(card, { avgType: "all", db }), {
			partial: false,
		});
		assert.equal(card.b19_list[0]?.accAvg, "Avg: 98.5000%");
		assert.equal(hits, 1);
	} finally {
		server.close();
	}
});
