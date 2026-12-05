import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join, relative, sep } from "node:path";
import test from "node:test";

const ROOT = process.cwd();

const DIRECTIVE =
	/(?:biome-ignore|turbopackIgnore|@ts-(?:expect-error|ignore|nocheck)|(?:v8|c8|istanbul)\s+ignore)/;

const REGEX_PREV_WORDS = new Set([
	"return",
	"case",
	"throw",
	"in",
	"of",
	"typeof",
	"void",
	"delete",
	"new",
	"yield",
	"await",
	"else",
	"do",
]);

const REGEX_PREV_CHARS = new Set([
	"",
	"(",
	"[",
	"{",
	",",
	";",
	":",
	"=",
	"!",
	"&",
	"|",
	"?",
	"+",
	"-",
	"*",
	"%",
	"^",
	"~",
	"<",
	">",
]);

const SKIP_GENERATED = new Set([
	"src/phi/art-compiled.ts",
	"src/phi/css/bundle.ts",
]);

const EMOJI_RE = /\p{Emoji_Presentation}|\uFE0F/u;
const INSTANCEOF_CROSS_LAYER =
	/\binstanceof\s+(?:TapApiError|PhigrosCloudError)\b/;
const RAW_NEXT_LINK =
	/(?:^|\n)[ \t]*import\s+(?:[A-Za-z_$][\w$]*|\*\s+as\s+[A-Za-z_$][\w$]*)(?:\s*,\s*\{[^}]*\})?\s+from\s+["']next\/link["']/;
const BARE_FONT_CJK = /var\(\s*--font-cjk\s*\)/;
const LOCAL_IMPORT =
	/(?:import|export)\s+(?:type\s+)?[\s\S]*?\sfrom\s+["']([^"']+)["']/g;
const PEER_PROFILE_BAN =
	/\b(?:phib19|allAccAvg|accRank)\b|["'][^"']*(?:leaderboard|score-avg)[^"']*["']/;

function rel(file: string): string {
	return relative(ROOT, file).split(sep).join("/");
}

function walk(dir: string, exts: readonly string[]): string[] {
	const full = join(ROOT, dir);
	if (!existsSync(full)) return [];
	const out: string[] = [];
	const visit = (cur: string) => {
		for (const entry of readdirSync(cur, { withFileTypes: true })) {
			const next = join(cur, entry.name);
			const key = rel(next);
			if (entry.isDirectory()) {
				if (key === "src/drawings") continue;
				visit(next);
			} else if (
				exts.some((ext) => entry.name.endsWith(ext)) &&
				!SKIP_GENERATED.has(key)
			) {
				out.push(next);
			}
		}
	};
	visit(full);
	return out;
}

function findJsComments(src: string): { line: number; text: string }[] {
	const out: { line: number; text: string }[] = [];
	let i = 0;
	let line = 1;
	const n = src.length;
	const tplBraces: number[] = [];
	let prevSig = "";
	let prevWord = "";

	const scanTemplate = () => {
		while (i < n) {
			const ch = src[i];
			if (ch === "\\") {
				if (src[i + 1] === "\n") line++;
				i += 2;
				continue;
			}
			if (ch === "`") {
				i++;
				prevSig = "`";
				prevWord = "";
				return;
			}
			if (ch === "$" && src[i + 1] === "{") {
				i += 2;
				tplBraces.push(0);
				prevSig = "{";
				prevWord = "";
				return;
			}
			if (ch === "\n") line++;
			i++;
		}
	};

	while (i < n) {
		const ch = src[i]!;
		const next = src[i + 1];
		if (ch === "\n") {
			line++;
			i++;
			continue;
		}
		if (ch === " " || ch === "\t" || ch === "\r") {
			i++;
			continue;
		}
		if (i === 0 && ch === "#" && next === "!") {
			while (i < n && src[i] !== "\n") i++;
			continue;
		}
		if (ch === "/" && next === "/") {
			const start = i;
			const startLine = line;
			while (i < n && src[i] !== "\n") i++;
			out.push({ line: startLine, text: src.slice(start, i) });
			continue;
		}
		if (ch === "/" && next === "*") {
			const start = i;
			const startLine = line;
			i += 2;
			while (i < n && !(src[i] === "*" && src[i + 1] === "/")) {
				if (src[i] === "\n") line++;
				i++;
			}
			i += 2;
			out.push({ line: startLine, text: src.slice(start, i) });
			continue;
		}
		if (ch === '"' || ch === "'") {
			const quote = ch;
			i++;
			while (i < n && src[i] !== quote) {
				if (src[i] === "\\") {
					if (src[i + 1] === "\n") line++;
					i += 2;
					continue;
				}
				if (src[i] === "\n") line++;
				i++;
			}
			i++;
			prevSig = quote;
			prevWord = "";
			continue;
		}
		if (ch === "`") {
			i++;
			scanTemplate();
			continue;
		}
		if (
			ch === "/" &&
			prevSig !== "<" &&
			(REGEX_PREV_CHARS.has(prevSig) || REGEX_PREV_WORDS.has(prevWord))
		) {
			let j = i + 1;
			let inClass = false;
			let ok = false;
			while (j < n && src[j] !== "\n") {
				if (src[j] === "\\") {
					j += 2;
					continue;
				}
				if (src[j] === "[") inClass = true;
				else if (src[j] === "]") inClass = false;
				else if (src[j] === "/" && !inClass) {
					ok = true;
					j++;
					break;
				}
				j++;
			}
			if (ok) {
				while (j < n && /[a-z]/i.test(src[j]!)) j++;
				i = j;
				prevSig = "/";
				prevWord = "";
				continue;
			}
		}
		if (ch === "{" && tplBraces.length > 0) {
			tplBraces[tplBraces.length - 1]!++;
			i++;
			prevSig = "{";
			prevWord = "";
			continue;
		}
		if (ch === "}" && tplBraces.length > 0) {
			if (tplBraces[tplBraces.length - 1] === 0) {
				tplBraces.pop();
				i++;
				scanTemplate();
				continue;
			}
			tplBraces[tplBraces.length - 1]!--;
			i++;
			prevSig = "}";
			prevWord = "";
			continue;
		}
		if (/[A-Za-z_$]/.test(ch)) {
			const start = i;
			while (i < n && /[A-Za-z0-9_$]/.test(src[i]!)) i++;
			prevWord = src.slice(start, i);
			prevSig = "id";
			continue;
		}
		prevSig = ch;
		prevWord = "";
		i++;
	}
	return out;
}

function findCssComments(src: string): { line: number; text: string }[] {
	const out: { line: number; text: string }[] = [];
	let i = 0;
	let line = 1;
	const n = src.length;
	while (i < n) {
		const ch = src[i]!;
		if (ch === "\n") {
			line++;
			i++;
			continue;
		}
		if (ch === '"' || ch === "'") {
			const quote = ch;
			i++;
			while (i < n && src[i] !== quote) {
				if (src[i] === "\\") {
					if (src[i + 1] === "\n") line++;
					i += 2;
					continue;
				}
				if (src[i] === "\n") line++;
				i++;
			}
			i++;
			continue;
		}
		if (ch === "/" && src[i + 1] === "*") {
			const start = i;
			const startLine = line;
			i += 2;
			while (i < n && !(src[i] === "*" && src[i + 1] === "/")) {
				if (src[i] === "\n") line++;
				i++;
			}
			i += 2;
			out.push({ line: startLine, text: src.slice(start, i) });
			continue;
		}
		i++;
	}
	return out;
}

function nonDirectiveJsComments(src: string) {
	return findJsComments(src).filter((c) => !DIRECTIVE.test(c.text));
}

function nonDirectiveCssComments(src: string) {
	return findCssComments(src).filter((c) => !DIRECTIVE.test(c.text));
}

function resolveLocal(from: string, spec: string): string | undefined {
	const base = spec.startsWith("@/")
		? join(ROOT, "src", spec.slice(2))
		: spec.startsWith(".")
			? join(dirname(from), spec)
			: undefined;
	if (!base) return undefined;
	for (const ext of ["", ".ts", ".tsx", "/index.ts", "/index.tsx"]) {
		const candidate = base + ext;
		if (existsSync(candidate)) return candidate;
	}
	return undefined;
}

test("source files stay comment-free except tool directives", () => {
	const codeFiles = [
		...walk("src", [".ts", ".tsx", ".mjs", ".js"]),
		...walk("scripts", [".ts", ".mjs", ".js"]),
		...walk("tools", [".ts", ".mjs", ".js"]),
	];
	assert.ok(codeFiles.length > 0);
	const offenders: string[] = [];
	for (const file of codeFiles) {
		for (const hit of nonDirectiveJsComments(readFileSync(file, "utf8"))) {
			offenders.push(`${rel(file)}:${hit.line}: ${hit.text.slice(0, 80)}`);
		}
	}
	for (const file of walk("src", [".css"])) {
		for (const hit of nonDirectiveCssComments(readFileSync(file, "utf8"))) {
			offenders.push(`${rel(file)}:${hit.line}: ${hit.text.slice(0, 80)}`);
		}
	}
	assert.deepEqual(
		offenders,
		[],
		`remove non-directive comments from source files:\n${offenders.join("\n")}`,
	);
});

test("comment scanners catch code and CSS comments while ignoring directives, strings and regexes", () => {
	assert.equal(nonDirectiveJsComments("const x = 1; // note\n").length, 1);
	assert.equal(
		nonDirectiveJsComments("type T = { /** doc */ a: number };\n").length,
		1,
	);
	assert.equal(
		nonDirectiveJsComments("const v = <div>{/* note */}</div>;\n").length,
		1,
	);
	assert.equal(
		nonDirectiveJsComments(
			[
				"// biome-ignore lint/suspicious/noExplicitAny: test",
				'const a = /*turbopackIgnore: true*/ "https://phibot.dev/*x*/";',
				"const b = /https?:\\/\\/example\\.com\\/\\*y\\*\\//;",
				`const c = \`http://\${a}/z /* not a comment */\`;`,
				"const d = 10 / 2 / 5;",
			].join("\n"),
		).length,
		0,
	);
	assert.equal(
		nonDirectiveCssComments("body { /* note */ color: red; }").length,
		1,
	);
	assert.equal(
		nonDirectiveCssComments(
			'a { /* biome-ignore lint/a11y/noSvgWithoutTitle: ok */ content: "/* ok */"; }',
		).length,
		0,
	);
});

test("webui source contains no emoji-presentation characters", () => {
	const files = walk("src", [".ts", ".tsx", ".css"]).filter(
		(file) => !/\.test\.tsx?$/.test(file),
	);
	assert.ok(files.length > 0);
	const offenders: string[] = [];
	for (const file of files) {
		const lines = readFileSync(file, "utf8").split("\n");
		lines.forEach((line, i) => {
			if (EMOJI_RE.test(line)) {
				offenders.push(`${rel(file)}:${i + 1}: ${line.trim().slice(0, 80)}`);
			}
		});
	}
	assert.deepEqual(
		offenders,
		[],
		`use icons or plain text glyphs instead of emoji in webui:\n${offenders.join("\n")}`,
	);
	assert.equal(EMOJI_RE.test("🟥🟩✅⭐"), true);
	assert.equal(EMOJI_RE.test("✔\uFE0F"), true);
	assert.equal(EMOJI_RE.test("× ● — · → ↗ ★"), false);
});

test("production code checks cross-layer errors by name rather than instanceof", () => {
	const files = walk("src", [".ts", ".tsx"]).filter(
		(file) => !/\.test\.tsx?$/.test(file),
	);
	const offenders: string[] = [];
	for (const file of files) {
		const text = readFileSync(file, "utf8");
		if (INSTANCEOF_CROSS_LAYER.test(text)) offenders.push(rel(file));
	}
	assert.deepEqual(
		offenders,
		[],
		`use isTapApiError / isPhigrosCloudError instead of instanceof:\n${offenders.join("\n")}`,
	);
	assert.equal(INSTANCEOF_CROSS_LAYER.test("err instanceof TapApiError"), true);
	assert.equal(
		INSTANCEOF_CROSS_LAYER.test("err instanceof PhigrosCloudError"),
		true,
	);
	assert.equal(INSTANCEOF_CROSS_LAYER.test("isTapApiError(err)"), false);
});

test("links go through LocaleLink rather than importing next/link directly", () => {
	const files = walk("src", [".ts", ".tsx"]).filter(
		(file) =>
			!/\.test\.tsx?$/.test(file) &&
			rel(file) !== "src/components/LocaleLink.tsx",
	);
	const offenders = files
		.filter((file) => RAW_NEXT_LINK.test(readFileSync(file, "utf8")))
		.map(rel);
	assert.deepEqual(
		offenders,
		[],
		`import Link from "@/components/LocaleLink" instead of "next/link":\n${offenders.join("\n")}`,
	);
	assert.equal(RAW_NEXT_LINK.test('import Link from "next/link";'), true);
	assert.equal(
		RAW_NEXT_LINK.test('import { useLinkStatus } from "next/link";'),
		false,
	);
});

test("site CSS never references var(--font-cjk) without a fallback", () => {
	const files = walk("src", [".css"]);
	const offenders = files
		.filter((file) => BARE_FONT_CJK.test(readFileSync(file, "utf8")))
		.map(rel);
	assert.deepEqual(
		offenders,
		[],
		`provide a fallback in var(--font-cjk, "PingFang SC"):\n${offenders.join("\n")}`,
	);
	assert.equal(
		BARE_FONT_CJK.test("font-family: var(--font-cjk), sans-serif;"),
		true,
	);
	assert.equal(
		BARE_FONT_CJK.test('font-family: var(--font-cjk, "PingFang SC");'),
		false,
	);
});

test("tag-profile stays self-relative and never pulls peer leaderboard modules", () => {
	const seen = new Set<string>();
	const queue = [join(ROOT, "src/phi/lib/tag-profile.ts")];
	const offenders: string[] = [];
	while (queue.length > 0) {
		const file = queue.pop()!;
		if (seen.has(file)) continue;
		seen.add(file);
		const text = readFileSync(file, "utf8");
		if (PEER_PROFILE_BAN.test(text)) offenders.push(rel(file));
		for (const [, spec = ""] of text.matchAll(LOCAL_IMPORT)) {
			const next = resolveLocal(file, spec);
			if (next) queue.push(next);
		}
	}
	assert.ok(seen.size > 0);
	assert.deepEqual(
		offenders,
		[],
		`chart tag profile must remain self-relative (no phib19/leaderboard imports):\n${offenders.join("\n")}`,
	);
});

test("repo uses pnpm only, keeps next-auth v5 and matched exact Takumi/Biome pins, and ignores local tooling on Vercel", () => {
	assert.equal(existsSync(join(ROOT, "pnpm-lock.yaml")), true);
	assert.equal(existsSync(join(ROOT, "package-lock.json")), false);
	assert.equal(existsSync(join(ROOT, "yarn.lock")), false);

	const pkg = JSON.parse(readFileSync(join(ROOT, "package.json"), "utf8")) as {
		dependencies: Record<string, string>;
		devDependencies: Record<string, string>;
	};
	assert.match(
		pkg.dependencies["next-auth"] ?? "",
		/^\^?5\./,
		"next-auth must stay on v5",
	);
	const takumiCore = pkg.dependencies["@takumi-rs/core"] ?? "";
	const takumiJs = pkg.dependencies["takumi-js"] ?? "";
	assert.match(
		takumiCore,
		/^\d+\.\d+\.\d+/,
		"@takumi-rs/core must be an exact pin",
	);
	assert.equal(
		takumiCore,
		takumiJs,
		"@takumi-rs/core and takumi-js must stay pinned to the same version",
	);

	const biome = JSON.parse(readFileSync(join(ROOT, "biome.json"), "utf8")) as {
		$schema?: string;
	};
	const biomeVer = (pkg.devDependencies["@biomejs/biome"] ?? "").replace(
		/^[^\d]+/,
		"",
	);
	assert.ok(
		biome.$schema?.includes(`/schemas/${biomeVer}/schema.json`),
		`biome.json $schema must match @biomejs/biome ${biomeVer}`,
	);

	const vercelIgnore = readFileSync(join(ROOT, ".vercelignore"), "utf8")
		.split("\n")
		.map((line) => line.trim());
	for (const required of [".codegraph", "plans", ".playwright-mcp"]) {
		assert.ok(
			vercelIgnore.includes(required),
			`.vercelignore must exclude ${required}`,
		);
	}
});
