import { createHash } from "node:crypto";
import { evictToBudget } from "@/phi/lib/lru";

export const MEM_IMAGE_PREFIX = "phi-mem://";
const MAX_MEM_IMAGE_BYTES = 24 * 1024 * 1024;
const MAX_SINGLE_IMAGE_BYTES = 8 * 1024 * 1024;

const store = new Map<string, Buffer>();
let totalBytes = 0;

export function isMemImageUrl(src: string): boolean {
	return src.startsWith(MEM_IMAGE_PREFIX);
}

export function memImageUrl(key: string, ext = ""): string {
	const digest = createHash("sha256").update(key).digest("hex").slice(0, 24);
	const cleanExt = ext?.startsWith(".") ? ext : ext ? `.${ext}` : "";
	return `${MEM_IMAGE_PREFIX}${digest}${cleanExt}`;
}

export function registerMemImage(
	key: string,
	data: Buffer,
	ext = "",
): string | undefined {
	if (!data.byteLength || data.byteLength > MAX_SINGLE_IMAGE_BYTES) {
		return undefined;
	}
	const url = memImageUrl(key, ext);
	const prev = store.get(url);
	if (prev) totalBytes -= prev.byteLength;
	store.delete(url);
	store.set(url, data);
	totalBytes += data.byteLength;
	totalBytes = evictToBudget(
		store,
		totalBytes,
		MAX_MEM_IMAGE_BYTES,
		(buf) => buf.byteLength,
	);
	return url;
}

export function readMemImage(url: string): Buffer | undefined {
	const hit = store.get(url);
	if (!hit) return undefined;
	store.delete(url);
	store.set(url, hit);
	return hit;
}

export function resetMemImagesForTest() {
	store.clear();
	totalBytes = 0;
}
