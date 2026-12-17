import assert from "node:assert/strict";
import test from "node:test";
import { RenderEngine } from "./engine";

type Calls = { render: number; measure: number };

async function countingEngine() {
	const engine = new RenderEngine();
	await engine.init();
	const inner = engine as unknown as {
		renderer: {
			render: (...args: unknown[]) => Promise<Buffer>;
			measure: (...args: unknown[]) => Promise<unknown>;
			registerFont: (...args: unknown[]) => Promise<unknown>;
		};
	};
	const real = inner.renderer;
	const calls: Calls = { render: 0, measure: 0 };
	inner.renderer = {
		render: (...args) => {
			calls.render++;
			return real.render(...args);
		},
		measure: (...args) => {
			calls.measure++;
			return real.measure(...args);
		},
		registerFont: (...args) => real.registerFont(...args),
	};
	return { engine, calls };
}

const card = (colour: string, image = "") =>
	`<!DOCTYPE html><html><body style="margin:0"><div style="width:100%;height:90px;background:${colour}">${image}</div></body></html>`;
const WEBP = { width: 200, format: "webp", quality: 80, effort: 0 } as const;

test("an unchanged card is never rasterized, measured or encoded twice", async () => {
	const { engine, calls } = await countingEngine();
	const first = await engine.renderHtml(card("#3060c0"), WEBP);
	const after = { ...calls };
	assert.deepEqual(after, { render: 1, measure: 1 });
	for (const height of [undefined, first.height]) {
		const again = await engine.renderHtml(card("#3060c0"), { ...WEBP, height });
		assert.deepEqual(again.bytes, first.bytes);
		assert.equal(again.height, first.height);
		assert.equal(again.timings?.rasterMs, 0);
		assert.equal(again.timings?.encodeMs, 0);
	}
	assert.deepEqual(calls, after);
	await engine.close();
});

test("any change to the markup, image bytes, encoding or height paints again", async () => {
	const { engine, calls } = await countingEngine();
	const png = (fill: string) =>
		`<img style="width:20px;height:20px" src="data:image/svg+xml;base64,${Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="20" height="20"><rect width="20" height="20" fill="${fill}"/></svg>`).toString("base64")}">`;
	const base = await engine.renderHtml(card("#101018", png("red")), WEBP);
	const variants = [
		() => engine.renderHtml(card("#101019", png("red")), WEBP),
		() => engine.renderHtml(card("#101018", png("blue")), WEBP),
		() =>
			engine.renderHtml(card("#101018", png("red")), { ...WEBP, quality: 70 }),
		() =>
			engine.renderHtml(card("#101018", png("red")), {
				...WEBP,
				height: base.height + 40,
			}),
		() =>
			engine.renderHtml(card("#101018", png("red")), {
				...WEBP,
				badge: "left",
			}),
	];
	let painted = calls.render;
	for (const paint of variants) {
		await paint();
		assert.equal(calls.render, ++painted);
	}
	await engine.close();
});

test("a height handed in never answers a card that has to be measured", async () => {
	const { engine, calls } = await countingEngine();
	await engine.renderHtml(card("#204020"), { ...WEBP, height: 300 });
	const measured = await engine.renderHtml(card("#204020"), WEBP);
	assert.equal(calls.render, 2);
	assert.notEqual(measured.height, 300);
	await engine.close();
});
