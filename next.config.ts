import { execFileSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type { NextConfig } from "next";

const dir = path.dirname(fileURLToPath(import.meta.url));

export function commitSha(): string {
	const fromVercel = process.env.VERCEL_GIT_COMMIT_SHA?.trim();
	if (fromVercel) return fromVercel;
	try {
		return execFileSync("git", ["rev-parse", "HEAD"], {
			cwd: dir,
			encoding: "utf8",
			stdio: ["ignore", "pipe", "ignore"],
		}).trim();
	} catch {
		return "";
	}
}

const phiRenderAssets = [
	"./phi-assets/html/**/*.{art,css,woff2,ttf,otf,png,jpg,jpeg,webp,svg}",
	"./src/fonts/noto-sans-sc-400.woff2",
];

const foreignBinaries = [
	"**/@img/sharp-darwin-*/**",
	"**/@img/sharp-libvips-darwin-*/**",
	"**/@img/sharp-linuxmusl-*/**",
	"**/@img/sharp-libvips-linuxmusl-*/**",
	"**/@img/sharp-linux-arm*/**",
	"**/@img/sharp-libvips-linux-arm*/**",
	"**/@img/sharp-linux-ppc64/**",
	"**/@img/sharp-libvips-linux-ppc64/**",
	"**/@img/sharp-linux-riscv64/**",
	"**/@img/sharp-libvips-linux-riscv64/**",
	"**/@img/sharp-linux-s390x/**",
	"**/@img/sharp-libvips-linux-s390x/**",
	"**/@img/sharp-win32-*/**",
	"**/@img/sharp-wasm32/**",
	"**/@takumi-rs/core-darwin-*/**",
	"**/@takumi-rs/core-linux-arm64-*/**",
	"**/@takumi-rs/core-linux-x64-musl/**",
	"**/@takumi-rs/core-win32-*/**",
	"**/@takumi-rs/wasm/**",
];

export const nonCardRoutes = [
	"/\\[locale\\]",
	"/api/assets",
	"/api/auth/**",
	"/api/badge/**",
	"/api/bind/**",
	"/api/cache/**",
	"/api/charts",
	"/api/chart-board",
	"/api/chart-stats",
	"/api/dare",
	"/api/guess/**",
	"/api/guess",
	"/api/leaderboard",
	"/api/locale",
	"/api/login/**",
	"/api/manual",
	"/api/me",
	"/api/migrate/**",
	"/api/notes",
	"/api/phira/route",
	"/api/phira/bind",
	"/api/phira/unbind",
	"/api/phira/refresh",
	"/api/phira/charts",
	"/api/phira/users",
	"/api/phira/cache/**",
	"/api/phira/extras",
	"/api/phira/offline-charts",
	"/api/phira/offline-charts/**",
	"/api/phira-community/cache/**",
	"/api/phira-community/cover",
	"/api/phira-community/offline",
	"/api/phira-community/refresh",
	"/api/phira-community/sync",
	"/api/recap",
	"/api/practice-list",
	"/api/preview-source",
	"/api/refresh",
	"/api/revalidate",
	"/api/save-relay/**",
	"/api/search",
	"/api/share",
	"/api/session",
	"/api/sim",
	"/api/unbind",
	"/render/**",
	"/sitemap.xml",
];
export const renderOnly = ["phi-assets/html/**", "src/fonts/**"];
const webFonts = ["src/fonts/outfit-*", "src/fonts/OFL-*"];

const nextConfig: NextConfig = {
	agentRules: false,
	poweredByHeader: false,
	env: { NEXT_PUBLIC_COMMIT_SHA: commitSha() },
	async headers() {
		return [
			{
				source: "/:path*",
				headers: [
					{ key: "X-Content-Type-Options", value: "nosniff" },
					{
						key: "Referrer-Policy",
						value: "strict-origin-when-cross-origin",
					},
				],
			},
			{
				source: "/((?!api/badge/).*)",
				headers: [
					{
						key: "Content-Security-Policy",
						value: "frame-ancestors 'self'",
					},
					{ key: "X-Frame-Options", value: "SAMEORIGIN" },
				],
			},
		];
	},
	outputFileTracingRoot: dir,
	outputFileTracingIncludes: {
		"/api/card/*": phiRenderAssets,
		"/api/public/*/card/*": phiRenderAssets,
		"/api/phira/card/*": phiRenderAssets,
		"/api/phira-community/card/*": phiRenderAssets,
		"/api/og/*": phiRenderAssets,
		"/api/snapshot": phiRenderAssets,
	},
	outputFileTracingExcludes: {
		"/**": [
			"scripts/**",
			"phi-assets/original_ill/**",
			"public/**",
			"**/*.tsbuildinfo",
			...foreignBinaries,
			...webFonts,
		],
		...Object.fromEntries(nonCardRoutes.map((route) => [route, renderOnly])),
	},
	serverExternalPackages: [
		"undici",
		"takumi-js",
		"takumi-js/helpers/html",
		"@takumi-rs/core",
		"@takumi-rs/helpers",
		"jszip",
		"yaml",
		"qrcode",
		"sharp",
	],
	turbopack: {
		root: dir,
	},
};

export default nextConfig;
