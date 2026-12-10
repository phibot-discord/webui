import assert from "node:assert/strict";
import test from "node:test";
import { envelopeValue, PlayPlan } from "./audio";
import type { AudioPlan } from "./firstplay/types";

const near = (a: number, b: number, eps = 1e-9, msg?: string) =>
	assert.ok(Math.abs(a - b) <= eps, `${msg ?? ""} ${a} != ${b}`);

const buffer = (duration: number) => ({ duration }) as unknown as AudioBuffer;
const sounds: Record<string, AudioBuffer> = { s2: buffer(2), s4: buffer(4) };
const plan = (plans: AudioPlan[], lead = 0) =>
	new PlayPlan(plans, lead, (pid) => sounds[pid] ?? null);

test("without a script the time warp is the identity", () => {
	const p = plan([{}]);
	for (const t of [-3, 0, 12.5, 400]) assert.equal(p.warp(t), t);
	assert.equal(p.end, Number.POSITIVE_INFINITY);
	assert.equal(p.hitLimit, Number.POSITIVE_INFINITY);
	assert.deepEqual(p.music(10, 0.2, 100), [
		{
			start: 10,
			offset: 10.2,
			rate: 1,
			loop: null,
			stop: Number.POSITIVE_INFINITY,
		},
	]);
});

test("a looped window replays chart time and music until its repeats run out", () => {
	const p = plan([
		{
			script: {
				at: 111.725,
				segments: [{ from: 111.625, to: 111.725, repeat: 50 }],
			},
			end: 120,
		},
	]);
	near(p.warp(111.7), 111.7);
	near(p.warp(111.725), 111.625);
	near(p.warp(111.775), 111.675);
	near(p.warp(111.83), 111.63, 1e-9);
	near(p.scriptEnd, 111.725 + 5, 1e-9);
	assert.equal(p.warp(117), 117);
	assert.equal(p.hitLimit, 111.725);
	assert.equal(p.end, 120);
	const pieces = p.music(111.8, 0.5, 200);
	assert.equal(pieces.length, 1);
	const s = pieces[0]!;
	near(s.start, 111.8);
	near(s.offset, 111.625 + 0.075 + 0.5, 1e-9);
	assert.deepEqual(s.loop, [112.125, 112.225]);
	near(s.stop, 116.725, 1e-9);
	const before = p.music(100, 0.5, 200);
	assert.equal(before.length, 2);
	assert.equal(before[0]!.stop, 111.725);
	near(before[1]!.start, 111.725);
	near(before[1]!.offset, 112.125);
});

test("segments play in order at their rate, then the music is silent", () => {
	const p = plan([
		{
			script: {
				at: 10,
				segments: [
					{ from: 10, to: 10.5, rate: 0.5, repeat: 2 },
					{ from: 20, to: 22 },
				],
			},
		},
	]);
	near(p.warp(10.5), 10.25);
	near(p.warp(11.5), 10.25);
	near(p.warp(12.5), 20.5);
	assert.equal(p.warp(14.5), 14.5);
	const pieces = p.music(11.5, 0, 100);
	assert.equal(pieces.length, 2);
	assert.equal(pieces[0]!.rate, 0.5);
	near(pieces[0]!.offset, 10.25);
	near(pieces[0]!.stop, 12);
	near(pieces[1]!.start, 12);
	assert.equal(pieces[1]!.loop, null);
	near(pieces[1]!.stop, 14);
	assert.deepEqual(p.music(15, 0, 100), []);
});

test("an infinite repeat never ends and broken segments are skipped", () => {
	const p = plan([
		{
			script: {
				at: 5,
				segments: [
					{ from: 3, to: 2 },
					{ from: 4, to: 5, repeat: Number.POSITIVE_INFINITY },
					{ from: 7, to: 8 },
				],
			},
		},
	]);
	assert.equal(p.spans.length, 1);
	near(p.warp(1005.25), 4.25);
	const [s] = p.music(1005.25, 0, 100);
	assert.equal(s?.stop, Number.POSITIVE_INFINITY);
});

test("the lead pre-roll starts the music at buffer zero", () => {
	const p = plan([{}], 5);
	assert.equal(p.lead, 5);
	assert.deepEqual(p.music(-5.3, 0.3, 100), [
		{
			start: -0.3,
			offset: 0,
			rate: 1,
			loop: null,
			stop: Number.POSITIVE_INFINITY,
		},
	]);
	assert.deepEqual(p.music(0, 0, 50), [
		{
			start: 0,
			offset: 0,
			rate: 1,
			loop: null,
			stop: Number.POSITIVE_INFINITY,
		},
	]);
	assert.deepEqual(p.music(60, 0, 50), []);
});

test("cues start mid-way on seek, loop, stop and fade", () => {
	const p = plan([
		{
			cues: [
				{ at: 10, sound: "s2" },
				{
					at: 20,
					sound: "s4",
					loop: true,
					stop: 30,
					fadeIn: 1,
					fadeOut: 2,
					gain: 0.5,
				},
				{ at: 40, sound: "s2", rate: 2 },
				{ at: 1, sound: "missing" },
			],
		},
	]);
	assert.equal(p.cues.length, 3);
	const [a, b, c] = p.cues;
	assert.deepEqual(p.cue(a!, 5), { start: 10, offset: 0, stop: 12 });
	assert.deepEqual(p.cue(a!, 11.5), { start: 11.5, offset: 1.5, stop: 12 });
	assert.equal(p.cue(a!, 12), null);
	const mid = p.cue(b!, 29);
	assert.ok(mid);
	near(mid.offset, 1);
	assert.equal(mid.stop, 30);
	assert.equal(p.cue(b!, 30), null);
	assert.deepEqual(p.cue(c!, 40.5), { start: 40.5, offset: 1, stop: 41 });
	const g = p.cueGain(b!);
	near(envelopeValue(g, 20), 0);
	near(envelopeValue(g, 20.5), 0.25);
	near(envelopeValue(g, 25), 0.5);
	near(envelopeValue(g, 29), 0.25);
	near(envelopeValue(g, 30), 0);
});

test("music gain points interpolate linearly and multiply across mods", () => {
	const p = plan([
		{
			music: [
				{ at: 10, gain: 1 },
				{ at: 12, gain: 0 },
			],
		},
		{ music: [{ at: 11, gain: 0.5 }] },
	]);
	const g = p.gain;
	assert.ok(g);
	near(envelopeValue(g, 0), 0.5);
	near(envelopeValue(g, 10.5), 0.375);
	near(envelopeValue(g, 11.5), 0.125);
	near(envelopeValue(g, 20), 0);
	const single = plan([
		{
			music: [
				{ at: 5, gain: 1 },
				{ at: 5, gain: 0.2 },
			],
		},
	]).gain;
	assert.ok(single);
	near(envelopeValue(single, 4.9), 1);
	near(envelopeValue(single, 5.1), 0.2);
	assert.equal(plan([{}]).gain, null);
});

test("merged plans keep the earliest end and hit cut-off and the first script", () => {
	const p = plan([
		{ end: 150, hitsUntil: 140 },
		{ end: 160, hitsUntil: 130, script: { at: 135, segments: [] } },
		{ script: { at: 90, segments: [] } },
	]);
	assert.equal(p.end, 150);
	assert.equal(p.hitLimit, 130);
	assert.equal(p.warp(136), 136);
	assert.equal(p.scriptEnd, 135);
});
