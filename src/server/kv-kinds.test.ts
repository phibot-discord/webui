import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join, relative, sep } from "node:path";
import test from "node:test";
import { FRESH_KINDS, freshCopyKey, LAGGING_KINDS } from "./kv";

const ROOT = process.cwd();
const CALL = /(?<!\w)(?<!function )(?:kvKey|credentialKey)\(\s*(?:"(\w+)")?/g;
const LITERAL = /["'`]phi:(\w+):/g;

function sources(dir: string): string[] {
	return readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
		e.isDirectory()
			? sources(join(dir, e.name))
			: /\.tsx?$/.test(e.name) && !/\.test\.tsx?$/.test(e.name)
				? [join(dir, e.name)]
				: [],
	);
}

function scan(text: string): { kinds: string[]; unresolved: number } {
	const kinds: string[] = [];
	let unresolved = 0;
	for (const [, kind] of text.matchAll(CALL)) {
		if (kind) kinds.push(kind);
		else unresolved += 1;
	}
	for (const [, kind = ""] of text.matchAll(LITERAL)) kinds.push(kind);
	return { kinds, unresolved };
}

function survey() {
	const used = new Map<string, Set<string>>();
	const unresolved: string[] = [];
	const note = (kind: string, where: string) => {
		const files = used.get(kind) ?? new Set<string>();
		files.add(where);
		used.set(kind, files);
	};
	for (const file of sources(join(ROOT, "src"))) {
		const where = relative(ROOT, file).split(sep).join("/");
		const found = scan(readFileSync(file, "utf8"));
		for (const kind of found.kinds) note(kind, where);
		if (found.unresolved) unresolved.push(where);
	}
	const copy = freshCopyKey("phi:notes:u", "n").split(":")[1];
	assert.ok(copy, "a fresh copy key has a kind");
	note(copy, "src/server/kv.ts");
	return { used, unresolved };
}

const { used, unresolved } = survey();

test("the scan reads the kind from the first literal of a key", () => {
	assert.deepEqual(
		scan(
			[
				'kvKey("lb", "rank", "v2", id)',
				'kvKey("webCard", "png", kind, userId, etag)',
				'kvKey(\n\t"notes",\n\tuserId)',
				'credentialKey("userToken", userId)',
				`\`phi:save:\${token}\``,
				"function kvKey(...parts: string[]) {}",
				"kvKeyLabel(key)",
			].join("\n"),
		),
		{
			kinds: ["lb", "webCard", "notes", "userToken", "save"],
			unresolved: 0,
		},
	);
	assert.equal(scan("kvKey(kind, userId)").unresolved, 1);
});

test("every kvKey and credentialKey call names its kind as a literal", () => {
	assert.ok(used.size > 0);
	assert.deepEqual(
		unresolved,
		[],
		`the kind list cannot see a kind that is not a string literal, pass it as the first argument of kvKey or credentialKey in:\n${unresolved.join("\n")}`,
	);
});

test("every record kind the code addresses is in FRESH_KINDS or LAGGING_KINDS", () => {
	const missing = [...used]
		.filter(([kind]) => !FRESH_KINDS.has(kind) && !LAGGING_KINDS.has(kind))
		.sort(([a], [b]) => a.localeCompare(b))
		.map(([kind, files]) => `${kind} (${[...files].sort().join(", ")})`);
	assert.deepEqual(
		missing,
		[],
		`these record kinds are in neither list in src/server/kv.ts:\n${missing.join("\n")}\nDecide for each one. Written by one request and read back by the next (per-player state, flow state, locks, cooldowns): add it to FRESH_KINDS. A cache where a minute of lag is harmless: add it to LAGGING_KINDS.`,
	);
});

test("no record kind is in both FRESH_KINDS and LAGGING_KINDS", () => {
	const both = [...FRESH_KINDS].filter((kind) => LAGGING_KINDS.has(kind));
	assert.deepEqual(
		both,
		[],
		`a kind either gets a fresh copy or it does not, remove it from one list in src/server/kv.ts: ${both.join(", ")}`,
	);
});

test("every listed record kind is still used by the code", () => {
	const unused = [...FRESH_KINDS, ...LAGGING_KINDS].filter(
		(kind) => !used.has(kind),
	);
	assert.deepEqual(
		unused,
		[],
		`nothing in src builds a key of these kinds any more, remove them from FRESH_KINDS or LAGGING_KINDS in src/server/kv.ts: ${unused.join(", ")}`,
	);
});
