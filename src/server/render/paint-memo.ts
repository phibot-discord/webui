import { createHash } from "node:crypto";
import { evictToBudget } from "@/phi/lib/lru";
import type { RenderedImage } from "../sdk";

const MEMO_MAX_BYTES = 16 * 1024 * 1024;

type PaintInput = {
	html: string;
	images: ReadonlyArray<{ src: string; data: Uint8Array | ArrayBuffer }>;
	settings: unknown;
};
type Entry = { img: RenderedImage; measured: boolean };

const digests = new WeakMap<object, string>();

function digestOf(data: Uint8Array | ArrayBuffer): string {
	const known = digests.get(data);
	if (known) return known;
	const bytes = data instanceof Uint8Array ? data : new Uint8Array(data);
	const digest = createHash("sha256").update(bytes).digest("base64");
	digests.set(data, digest);
	return digest;
}

export function paintKey({ html, images, settings }: PaintInput): string {
	const rest = JSON.stringify([
		settings,
		images.map((image) => [image.src, digestOf(image.data)]),
	]);
	return createHash("sha256")
		.update(`${rest.length}|${rest}`)
		.update(html)
		.digest("base64");
}

function sizeOf({ img }: Entry): number {
	return [img, ...(img.alternates ?? [])].reduce(
		(sum, encoded) => sum + encoded.bytes.byteLength,
		0,
	);
}

export class PaintMemo {
	private entries = new Map<string, Entry>();
	private bytes = 0;

	get(key: string, height: number | undefined): RenderedImage | undefined {
		const hit = this.entries.get(key);
		if (!hit) return undefined;
		if (height ? hit.img.height !== height : !hit.measured) return undefined;
		this.entries.delete(key);
		this.entries.set(key, hit);
		return hit.img;
	}

	set(key: string, img: RenderedImage, measured: boolean) {
		const entry = { img, measured };
		const prev = this.entries.get(key);
		if (prev) this.bytes -= sizeOf(prev);
		this.entries.delete(key);
		this.entries.set(key, entry);
		this.bytes = evictToBudget(
			this.entries,
			this.bytes + sizeOf(entry),
			MEMO_MAX_BYTES,
			sizeOf,
		);
	}

	clear() {
		this.entries.clear();
		this.bytes = 0;
	}
}
