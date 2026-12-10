import assert from "node:assert/strict";
import test from "node:test";
import { Clip, Curve, Director, getEase, num, solveBezier } from "./track";
import type { ClipData, CurveKey, DirectorKey } from "./types";

const near = (a: number, b: number, eps: number, msg?: string) =>
	assert.ok(Math.abs(a - b) <= eps, `${msg ?? ""} ${a} != ${b}`);

test("getEase follows the game's 101-entry tables, one power off the names", () => {
	near(getEase(0.5, 0), 0.5, 1e-7);
	near(getEase(0.5, 1), 0.25, 1e-6);
	near(getEase(0.5, 2), 0.75, 1e-6);
	near(getEase(0.3, 4), 0.027, 1e-6);
	near(getEase(0.3, 7), 0.0081, 1e-6);
	near(getEase(0.3, 10), 0.00243, 1e-6);
	near(getEase(0.25, 3), 2 * 0.25 ** 2, 1e-6);
	near(getEase(0.75, 3), 1 - 2 * 0.25 ** 2, 1e-6);
	near(getEase(0.25, 12), 16 * 0.25 ** 5, 1e-6);
	assert.equal(getEase(0.4, 13), 0);
	assert.equal(getEase(0.4, 14), 1);
	for (let x = 0; x <= 1; x += 0.013) {
		near(getEase(x, 11), 1 - (1 - x) ** 5, 3e-4, `x=${x}`);
	}
});

test("getEase interpolates linearly between table entries and clamps outside", () => {
	const a = getEase(0.12, 4);
	const b = getEase(0.13, 4);
	near(getEase(0.125, 4), (a + b) / 2, 1e-7);
	assert.equal(getEase(1, 5), 1);
	assert.equal(getEase(3, 5), 1);
	assert.equal(getEase(-0.5, 5), 0);
	assert.equal(getEase(Number.NaN, 5), 0);
	assert.equal(getEase(Number.POSITIVE_INFINITY, 1), 0);
	const tiny = getEase(-0.005, 0);
	near(tiny, -0.005, 1e-6);
});

const key = (k: Partial<DirectorKey>): DirectorKey => ({
	time: 0,
	separated: 0,
	value: 0,
	endValue: 0,
	startValue: 0,
	easeType: 0,
	...k,
});

test("AnimationDirector.Evaluate holds the ends and eases between keys", () => {
	const d = new Director({
		keys: [
			key({ time: 1, value: 2 }),
			key({ time: 3, value: 6, easeType: 1 }),
			key({ time: 5, value: 10 }),
		],
	});
	assert.equal(new Director({ keys: [] }).evaluate(4), 0);
	assert.equal(d.evaluate(0), 2);
	near(d.evaluate(2), 4, 1e-9);
	near(d.evaluate(4), 6 + 4 * 0.25, 1e-6);
	assert.equal(d.evaluate(5), 10);
	assert.equal(d.evaluate(99), 10);
});

test("separated keys jump from startValue and arrive at endValue", () => {
	const d = new Director({
		keys: [
			key({ time: 0, separated: 1, value: 9, startValue: 1, endValue: 5 }),
			key({ time: 2, separated: 1, value: 9, startValue: 7, endValue: 3 }),
		],
	});
	assert.equal(d.evaluate(-1), 5);
	near(d.evaluate(1), 2, 1e-9);
	assert.equal(d.evaluate(2), 7);
	assert.equal(d.evaluate(3), 7);
});

test("ease types Zero and One pin a segment to one end", () => {
	const d = new Director({
		keys: [
			key({ time: 0, value: 1, easeType: 13 }),
			key({ time: 1, value: 3, easeType: 14 }),
			key({ time: 2, value: 5 }),
		],
	});
	assert.equal(d.evaluate(0.5), 1);
	assert.equal(d.evaluate(1.5), 5);
});

const weighted = (a: Partial<CurveKey>, b: Partial<CurveKey>) =>
	new Curve({
		m_Curve: [
			{
				time: 0,
				value: 0,
				inSlope: 0,
				outSlope: 0,
				weightedMode: 3,
				inWeight: 0,
				outWeight: 1 / 3,
				...a,
			},
			{
				time: 1,
				value: 1,
				inSlope: 0,
				outSlope: 0,
				weightedMode: 3,
				inWeight: 1 / 3,
				outWeight: 0,
				...b,
			},
		],
		m_PreInfinity: 2,
		m_PostInfinity: 2,
	});

test("weighted curves match the samples measured for the Message light band", () => {
	const band = weighted(
		{ outSlope: 0.20449, outWeight: 0.99468 },
		{ inSlope: 9.49467, inWeight: 0.05192 },
	);
	const want: [number, number][] = [
		[0.1, 0.0216],
		[0.25, 0.059],
		[0.5, 0.1425],
		[0.75, 0.2839],
		[0.9, 0.4678],
		[0.95, 0.6087],
		[0.98, 0.7958],
	];
	for (const [x, y] of want) near(band.evaluate(x), y, 6e-4, `p=${x}`);
	const smooth = weighted(
		{ outSlope: 0.57783, outWeight: 1 },
		{ inSlope: 9.49467, inWeight: 0.05192 },
	);
	const want2: [number, number][] = [
		[0.1, 0.0577],
		[0.5, 0.2885],
		[0.9, 0.5821],
		[0.98, 0.8141],
	];
	for (const [x, y] of want2) near(smooth.evaluate(x), y, 6e-4, `p=${x}`);
});

test("weights of one third reproduce the unweighted Hermite curve", () => {
	const plain = new Curve({
		m_Curve: [
			{ time: 0, value: 0, inSlope: 0, outSlope: 2, weightedMode: 0 },
			{ time: 2, value: 1, inSlope: -1, outSlope: 0, weightedMode: 0 },
		],
	});
	const third = new Curve({
		m_Curve: [
			{
				time: 0,
				value: 0,
				inSlope: 0,
				outSlope: 2,
				weightedMode: 2,
				outWeight: 1 / 3,
			},
			{
				time: 2,
				value: 1,
				inSlope: -1,
				outSlope: 0,
				weightedMode: 1,
				inWeight: 1 / 3,
			},
		],
	});
	for (let x = 0; x <= 2; x += 0.1) {
		near(third.evaluate(x), plain.evaluate(x), 1e-9, `x=${x}`);
	}
	near(plain.evaluate(1), 0.5 + 0.25 + 0.5, 1e-12);
});

test("infinite tangents step, and wrap modes clamp, repeat and ping-pong", () => {
	const step = new Curve({
		m_Curve: [
			{ time: 0, value: 1, inSlope: 0, outSlope: Number.POSITIVE_INFINITY },
			{ time: 1, value: 5, inSlope: 0, outSlope: 0 },
		],
	});
	assert.equal(step.evaluate(0.99), 1);
	assert.equal(step.evaluate(1), 5);
	const keys = [
		{ time: 0, value: 0, inSlope: 1, outSlope: 1 },
		{ time: 1, value: 1, inSlope: 1, outSlope: 1 },
	];
	const clamp = new Curve({
		m_Curve: keys,
		m_PreInfinity: 2,
		m_PostInfinity: 2,
	});
	assert.equal(clamp.evaluate(-3), 0);
	assert.equal(clamp.evaluate(7), 1);
	const loop = new Curve({
		m_Curve: keys,
		m_PreInfinity: 1,
		m_PostInfinity: 1,
	});
	near(loop.evaluate(2.25), 0.25, 1e-12);
	near(loop.evaluate(-0.25), 0.75, 1e-12);
	const pong = new Curve({
		m_Curve: keys,
		m_PreInfinity: 0,
		m_PostInfinity: 0,
	});
	near(pong.evaluate(1.25), 0.75, 1e-12);
	assert.equal(new Curve({ m_Curve: [] }).evaluate(3), 0);
	assert.equal(new Curve({ m_Curve: [keys[0]!] }).evaluate(3), 0);
});

test("the Bezier solver inverts the time polynomial", () => {
	for (const [a, b] of [
		[0, 1],
		[1, 0],
		[0.3, 0.6],
		[1, 0.94808],
	] as const) {
		for (let s = 0; s <= 1; s += 0.05) {
			const u = solveBezier(s, a, b);
			const r = 1 - u;
			near(3 * r * r * u * a + 3 * r * u * u * b + u * u * u, s, 1e-9);
		}
	}
});

test("director segments with ease 15 use the key's own curve", () => {
	const d = new Director({
		keys: [
			key({
				time: 10,
				value: 0,
				easeType: 15,
				animationCurve: {
					m_Curve: [
						{
							time: 0,
							value: 0,
							inSlope: 0.20449,
							outSlope: 0.20449,
							weightedMode: 3,
							inWeight: 0,
							outWeight: 0.99468,
						},
						{
							time: 1,
							value: 1,
							inSlope: 9.49467,
							outSlope: 9.49467,
							weightedMode: 3,
							inWeight: 0.05192,
							outWeight: 0,
						},
					],
				},
			}),
			key({ time: 12, value: 2 }),
		],
	});
	near(d.evaluate(11), 2 * 0.1425, 1.5e-3);
});

test("decoded clips sample Hermite keys, sprite swaps and events at clip time", () => {
	const data: ClipData = {
		m_Name: "Fade",
		length: 2,
		frameRate: 60,
		loop: true,
		curves: [
			{
				path: "Panel/Text",
				type: "CanvasGroup",
				attribute: "m_Alpha",
				keys: [
					[0, 0, 0.5, 0.5],
					[2, 1, 0.5, 0.5],
				],
			},
		],
		pptr: [
			{
				path: "Panel",
				type: "Image",
				attribute: "m_Sprite",
				keys: [
					[0, { $: "11" }],
					[1, { $: "22" }],
				],
			},
		],
		events: [
			{
				time: 1.5,
				functionName: "B",
				data: "",
				intParameter: 0,
				floatParameter: 0,
			},
			{
				time: 0.5,
				functionName: "A",
				data: "",
				intParameter: 0,
				floatParameter: 0,
			},
		],
	};
	const clip = new Clip(data);
	near(clip.value("Panel/Text", "m_Alpha", 1), 0.5, 1e-12);
	near(clip.value("Panel/Text", "m_Alpha", 3), 0.5, 1e-12);
	assert.equal(clip.value("Panel/Text", "m_Color.r", 1, 7), 7);
	assert.equal(clip.ref("Panel", "m_Sprite", 0.5), "11");
	assert.equal(clip.ref("Panel", "m_Sprite", 1.2), "22");
	assert.deepEqual(
		clip.fired(1.6).map((e) => e.functionName),
		["A", "B"],
	);
	assert.deepEqual(
		clip.fired(1.6, 1).map((e) => e.functionName),
		["B"],
	);
	const once = new Clip({ ...data, loop: false });
	assert.equal(once.time(5), 2);
	assert.equal(once.time(-1), 0);
});

test("numbers from the exporter accept the NaN and Infinity strings", () => {
	assert.equal(num("Infinity"), Number.POSITIVE_INFINITY);
	assert.equal(num("-Infinity"), Number.NEGATIVE_INFINITY);
	assert.equal(num("NaN", 3), 3);
	assert.equal(num("12"), 12);
	assert.equal(num(""), 0);
	assert.equal(num(null, 2), 2);
	assert.equal(num(true), 1);
});
