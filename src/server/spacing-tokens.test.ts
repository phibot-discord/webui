import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { basename, join } from "node:path";
import test from "node:test";

const SITE_DIR = join(process.cwd(), "src/app/styles");
const CARD_DIR = join(process.cwd(), "src/phi/css");
const ASSET_DIR = join(process.cwd(), "phi-assets/html");
const ONLY = process.env.SPACING_ONLY?.split(",").filter(Boolean);

const LEGACY_CARD_CSS = [
	"b19/b19.css",
	"update/update.css",
	"common/common.css",
];
const CARD_TEMPLATES = [
	"b19/b19.art",
	"update/update.art",
	"userinfo/info-classic.art",
];

const LADDER = [
	"--gap-bond",
	"--gap-peer",
	"--gap-row",
	"--gap-block",
	"--gap-group",
	"--gap-part",
	"--gap-section",
	"--gap-chapter",
];
const INSETS = [
	"--inset-chip",
	"--inset-cell",
	"--inset-control",
	"--inset-card",
	"--inset-panel",
	"--inset-page",
];

const SPACING_PROP =
	/^(?:margin|padding|scroll-margin|scroll-padding)(?:-(?:top|right|bottom|left|inline|block)(?:-(?:start|end))?)?$|^(?:gap|row-gap|column-gap)$/;
const SYSTEM_VAR =
	/^--(?:gap-[a-z]+|inset-[a-z]+|gutter|safe-bottom|nav-h|control-h|tap|radius(?:-[a-z]+)?)$/;
const SIZE_VAR = /-(?:w|h|size)$/;
const KEYWORD =
	/^(?:auto|inherit|initial|unset|normal|calc|max|min|clamp|env|safe-area-inset-(?:top|right|bottom|left))$/;

type Decl = { prop: string; value: string; line: number };

function declarations(css: string): Decl[] {
	const src = css.replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, " "));
	const out: Decl[] = [];
	for (const m of src.matchAll(
		/(?:^|[;{])\s*(-{0,2}[a-z][\w-]*)\s*:\s*([^;{}]+)(?=[;}])/g,
	)) {
		const at = (m.index ?? 0) + m[0].indexOf(m[1] ?? "");
		out.push({
			prop: m[1] ?? "",
			value: (m[2] ?? "").replace(/\s+/g, " ").trim(),
			line: src.slice(0, at).split("\n").length,
		});
	}
	return out;
}

function illegal(
	value: string,
	vars: ReadonlyMap<string, string[]>,
	seen: ReadonlySet<string> = new Set(),
): string | undefined {
	const rest = value.replace(/!important/g, " ");
	for (const m of rest.matchAll(
		/--[\w-]+|-?(?:\d+\.?\d*|\.\d+)(?:[a-z]+|%)?|[a-z][a-z-]*/gi,
	)) {
		const token = m[0];
		if (token.startsWith("--")) {
			if (SYSTEM_VAR.test(token) || SIZE_VAR.test(token)) continue;
			const values = vars.get(token);
			if (!values || seen.has(token)) return token;
			for (const v of values) {
				const bad = illegal(v, vars, new Set([...seen, token]));
				if (bad) return `${token} -> ${bad}`;
			}
			continue;
		}
		if (/^-?[\d.]/.test(token)) {
			const unit = token.replace(/^-?[\d.]+/, "");
			if (unit === "" || unit === "em" || unit === "%") continue;
			if (token === "1px" || token === "-1px") continue;
			return token;
		}
		if (token === "var" || KEYWORD.test(token)) continue;
		return token;
	}
	return undefined;
}

type Sheet = { name: string; decls: Decl[] };

function customProps(sheets: Sheet[]): Map<string, string[]> {
	const vars = new Map<string, string[]>();
	for (const { decls } of sheets) {
		for (const d of decls) {
			if (!d.prop.startsWith("--")) continue;
			vars.set(d.prop, [...(vars.get(d.prop) ?? []), d.value]);
		}
	}
	return vars;
}

function scan(sheets: Sheet[], vars: ReadonlyMap<string, string[]>): string[] {
	const out: string[] = [];
	for (const { name, decls } of sheets) {
		for (const d of decls) {
			if (!SPACING_PROP.test(d.prop)) continue;
			const bad = illegal(d.value, vars);
			if (bad) out.push(`${name}:${d.line} ${d.prop}: ${d.value} (${bad})`);
		}
	}
	return out;
}

function sheet(dir: string, name: string): Sheet {
	return { name, decls: declarations(readFileSync(join(dir, name), "utf8")) };
}

function offenders(dir: string, files: string[]): string[] {
	return files.flatMap((name) => {
		const one = [sheet(dir, name)];
		return scan(one, customProps(one));
	});
}

function inlineStyles(dir: string, name: string): Sheet {
	const src = readFileSync(join(dir, name), "utf8");
	const decls: Decl[] = [];
	for (const m of src.matchAll(/\sstyle="([^"]*)"/g)) {
		const line = src.slice(0, m.index).split("\n").length;
		for (const part of (m[1] ?? "").split(";")) {
			const cut = part.indexOf(":");
			if (cut < 0) continue;
			decls.push({
				prop: part.slice(0, cut).trim(),
				value: part.slice(cut + 1).trim(),
				line,
			});
		}
	}
	return { name, decls };
}

function cssFiles(dir: string, skip: (name: string) => boolean): string[] {
	return readdirSync(dir)
		.filter((name) => name.endsWith(".css") && !skip(name))
		.filter((name) => !ONLY || ONLY.includes(basename(name)))
		.sort();
}

function px(
	value: string | undefined,
	vars: ReadonlyMap<string, string>,
): number {
	const ref = value?.match(/^var\((--[\w-]+)\)$/)?.[1];
	if (ref) return px(vars.get(ref), vars);
	const m = value?.match(/^([\d.]+)(rem|px)$/);
	assert.ok(m, `not a plain length: ${value}`);
	return Number(m[1]) * (m[2] === "rem" ? 16 : 1);
}

function rising(names: string[], vars: ReadonlyMap<string, string>) {
	const sizes = names
		.filter((name) => vars.has(name))
		.map((name) => px(vars.get(name), vars));
	for (const size of sizes)
		assert.equal(size % 4, 0, `${size}px is off the grid`);
	return sizes;
}

test("spacing tokens sit on a 4px grid and each relation is wider than the one it contains", () => {
	const all = declarations(readFileSync(join(SITE_DIR, "tokens.css"), "utf8"));
	const phone = new Map<string, string>();
	const desktop = new Map<string, string>();
	for (const d of all) {
		if (!/^--(?:space|gap|inset)-/.test(d.prop)) continue;
		if (!phone.has(d.prop)) phone.set(d.prop, d.value);
		desktop.set(d.prop, d.value);
	}
	for (const [name, value] of phone) {
		const step = name.match(/^--space-(\d+)$/)?.[1];
		if (step) assert.equal(px(value, phone), Number(step) * 4, name);
	}
	const card = new Map<string, string>();
	for (const d of declarations(
		readFileSync(join(CARD_DIR, "tokens.css"), "utf8"),
	)) {
		if (/^--(?:gap|inset)-/.test(d.prop)) card.set(d.prop, d.value);
	}
	for (const vars of [phone, desktop, card]) {
		const gaps = rising(LADDER, vars);
		for (let i = 1; i < gaps.length; i++) {
			assert.ok((gaps[i] ?? 0) > (gaps[i - 1] ?? 0), LADDER[i]);
		}
		const insets = rising(INSETS, vars);
		for (let i = 1; i < insets.length; i++) {
			assert.ok((insets[i] ?? 0) >= (insets[i - 1] ?? 0), INSETS[i]);
		}
	}
	for (const [name, value] of card) {
		assert.equal(px(value, card), px(desktop.get(name), desktop), name);
	}
});

test("the spacing scanner accepts tokens and rejects raw lengths", () => {
	const vars = new Map([
		["--own", ["var(--gap-row)"]],
		["--raw", ["10px"]],
	]);
	for (const ok of [
		"0",
		"0 auto",
		"var(--gap-row) var(--inset-card)",
		"calc(var(--nav-h) + var(--gap-block))",
		"max(var(--inset-cell), env(safe-area-inset-right))",
		"0.15em",
		"-1px",
		"var(--own)",
		"0 0 0 var(--pp-axis-w)",
	]) {
		assert.equal(illegal(ok, vars), undefined, ok);
	}
	for (const bad of ["6px", "0.35rem", "var(--space-4)", "var(--raw)", "2vw"]) {
		assert.ok(illegal(bad, vars), bad);
	}
});

test("site CSS spaces things only with relation tokens", () => {
	const found = offenders(
		SITE_DIR,
		cssFiles(SITE_DIR, (name) => name === "tokens.css"),
	);
	assert.equal(
		found.length,
		0,
		`${found.length} raw gaps:\n${found.join("\n")}`,
	);
});

test("rendered card CSS, legacy sheets and template styles space things only with relation tokens", () => {
	const sheets = cssFiles(CARD_DIR, () => false).map((name) =>
		sheet(CARD_DIR, name),
	);
	const legacy = LEGACY_CARD_CSS.filter(
		(name) => !ONLY || ONLY.includes(basename(name)),
	).map((name) => sheet(ASSET_DIR, name));
	const inline = CARD_TEMPLATES.filter(
		(name) => !ONLY || ONLY.includes(basename(name)),
	).map((name) => inlineStyles(ASSET_DIR, name));
	const all = [...sheets, ...legacy, ...inline];
	const vars = customProps([
		...all,
		sheet(CARD_DIR, "tokens.css"),
		sheet(CARD_DIR, "knobs.css"),
	]);
	const found = scan(all, vars);
	assert.ok(legacy.length + inline.length > 0 || ONLY, "nothing scanned");
	assert.equal(
		found.length,
		0,
		`${found.length} raw gaps:\n${found.join("\n")}`,
	);
});
