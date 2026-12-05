import sharp from "sharp";
import { evictToBudget } from "@/phi/lib/lru";
import { poolAll } from "../pool";

export const TILE_MAX_EDGE = 640;
export const BG_MAX_EDGE = 2048;
export const LARGE_MAX_EDGE = 1536;
const BG_SRC = /illBlur|phi-web-ill-blur|phi-ill-blur|Star[12]\.png/i;
const LARGE_SRC = /[\\/]ill[\\/]/;

export type PaintImage = {
	src: string;
	data: Uint8Array;
	cache?: "auto" | "none";
};

export type SniffedImage = {
	width: number;
	height: number;
	format: "png" | "webp" | "jpeg";
	hasAlpha?: boolean;
};

export function sniffImageSize(data: Uint8Array): SniffedImage | undefined {
	const len = data.byteLength;
	if (
		len >= 26 &&
		data[0] === 0x89 &&
		data[1] === 0x50 &&
		data[2] === 0x4e &&
		data[3] === 0x47 &&
		data[4] === 0x0d &&
		data[5] === 0x0a &&
		data[6] === 0x1a &&
		data[7] === 0x0a &&
		data[12] === 0x49 &&
		data[13] === 0x48 &&
		data[14] === 0x44 &&
		data[15] === 0x52
	) {
		const view = new DataView(data.buffer, data.byteOffset, len);
		const width = view.getUint32(16, false);
		const height = view.getUint32(20, false);
		const colorType = data[25] ?? 6;
		const hasAlpha = colorType !== 0 && colorType !== 2;
		if (width > 0 && height > 0)
			return { width, height, format: "png", hasAlpha };
		return undefined;
	}

	if (len >= 4 && data[0] === 0xff && data[1] === 0xd8) {
		let off = 2;
		while (off + 4 <= len) {
			if (data[off] !== 0xff) break;
			while (off < len && data[off] === 0xff) off++;
			if (off >= len) break;
			const marker = data[off++]!;
			if (marker === 0xd9 || marker === 0xda) break;
			if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) continue;
			if (off + 2 > len) break;
			const segLen = (data[off]! << 8) | data[off + 1]!;
			if (segLen < 2 || off + segLen > len) break;
			if (
				(marker === 0xc0 || marker === 0xc1 || marker === 0xc2) &&
				segLen >= 7
			) {
				const height = (data[off + 3]! << 8) | data[off + 4]!;
				const width = (data[off + 5]! << 8) | data[off + 6]!;
				if (width > 0 && height > 0)
					return { width, height, format: "jpeg", hasAlpha: false };
				return undefined;
			}
			off += segLen;
		}
		return undefined;
	}

	if (
		len >= 25 &&
		data[0] === 0x52 &&
		data[1] === 0x49 &&
		data[2] === 0x46 &&
		data[3] === 0x46 &&
		data[8] === 0x57 &&
		data[9] === 0x45 &&
		data[10] === 0x42 &&
		data[11] === 0x50
	) {
		const c0 = data[12];
		const c1 = data[13];
		const c2 = data[14];
		const c3 = data[15];
		if (
			c0 === 0x56 &&
			c1 === 0x50 &&
			c2 === 0x38 &&
			c3 === 0x58 &&
			len >= 30 &&
			((data[20] ?? 0) & 0x02) === 0
		) {
			const width =
				1 +
				((data[24] ?? 0) | ((data[25] ?? 0) << 8) | ((data[26] ?? 0) << 16));
			const height =
				1 +
				((data[27] ?? 0) | ((data[28] ?? 0) << 8) | ((data[29] ?? 0) << 16));
			if (width > 0 && height > 0) return { width, height, format: "webp" };
			return undefined;
		}
		if (
			c0 === 0x56 &&
			c1 === 0x50 &&
			c2 === 0x38 &&
			c3 === 0x4c &&
			data[20] === 0x2f
		) {
			const view = new DataView(data.buffer, data.byteOffset, len);
			const bits = view.getUint32(21, true);
			const width = (bits & 0x3fff) + 1;
			const height = ((bits >>> 14) & 0x3fff) + 1;
			if (width > 0 && height > 0) return { width, height, format: "webp" };
			return undefined;
		}
		if (
			c0 === 0x56 &&
			c1 === 0x50 &&
			c2 === 0x38 &&
			c3 === 0x20 &&
			len >= 30 &&
			((data[20] ?? 0) & 1) === 0 &&
			data[23] === 0x9d &&
			data[24] === 0x01 &&
			data[25] === 0x2a
		) {
			const view = new DataView(data.buffer, data.byteOffset, len);
			const width = view.getUint16(26, true) & 0x3fff;
			const height = view.getUint16(28, true) & 0x3fff;
			if (width > 0 && height > 0) return { width, height, format: "webp" };
		}
	}

	return undefined;
}

export function maxEdgeFor(src: string) {
	if (BG_SRC.test(src)) return BG_MAX_EDGE;
	if (LARGE_SRC.test(src)) return LARGE_MAX_EDGE;
	return TILE_MAX_EDGE;
}

const fitted = new Map<string, Uint8Array>();
const FITTED_MAX_BYTES = 64 * 1024 * 1024;
let fittedBytes = 0;

function fitKey(image: PaintImage): string | undefined {
	if (/^data:/i.test(image.src)) return;
	return `${image.src}|${image.data.byteLength}`;
}

function rememberFitted(key: string, data: Uint8Array) {
	const prev = fitted.get(key);
	if (prev) fittedBytes -= prev.byteLength;
	fitted.delete(key);
	fitted.set(key, data);
	fittedBytes += data.byteLength;
	fittedBytes = evictToBudget(
		fitted,
		fittedBytes,
		FITTED_MAX_BYTES,
		(value) => value.byteLength,
	);
}

export async function fitPaintImages(
	images: PaintImage[],
): Promise<PaintImage[]> {
	if (!images.length) return images;
	const out = new Array<PaintImage>(images.length);
	await poolAll(images, 8, async (image, i) => {
		const key = fitKey(image);
		const hot = key ? fitted.get(key) : undefined;
		if (key && hot) {
			fitted.delete(key);
			fitted.set(key, hot);
			out[i] = hot === image.data ? image : { ...image, data: hot };
			return;
		}
		const done = await fitOne(image);
		if (key && done.data !== image.data) rememberFitted(key, done.data);
		out[i] = done;
	});
	return out;
}

const MAX_INPUT_PIXELS = 16_777_216;

function isSvgOrGif(data: Uint8Array): boolean {
	const len = data.byteLength;
	if (len < 4) return false;
	if (
		data[0] === 0x47 &&
		data[1] === 0x49 &&
		data[2] === 0x46 &&
		data[3] === 0x38
	) {
		return true;
	}
	let i = 0;
	if (len >= 3 && data[0] === 0xef && data[1] === 0xbb && data[2] === 0xbf) {
		i = 3;
	}
	while (i < len && i < 64 && data[i]! <= 0x20) i++;
	if (i >= len || data[i] !== 0x3c) return false;
	const head = Buffer.from(
		data.buffer,
		data.byteOffset + i,
		Math.min(256, len - i),
	).toString("latin1");
	return /^<(?:svg[\s>]|(\?xml|!--))/i.test(head) && /<svg[\s>]/i.test(head);
}

async function fitOne(image: PaintImage): Promise<PaintImage> {
	const maxEdge = maxEdgeFor(image.src);
	const fast = sniffImageSize(image.data);
	if (fast && fast.width * fast.height > MAX_INPUT_PIXELS) return image;
	if (fast && Math.max(fast.width, fast.height) <= maxEdge) return image;
	if (!fast && isSvgOrGif(image.data)) return image;
	try {
		let hasAlpha = fast?.hasAlpha;
		if (!fast) {
			const meta = await sharp(image.data, {
				failOn: "none",
				limitInputPixels: MAX_INPUT_PIXELS,
			}).metadata();
			if (meta.format === "svg" || meta.format === "gif") return image;
			const w = meta.width ?? 0;
			const h = meta.height ?? 0;
			if (!w || !h || w * h > MAX_INPUT_PIXELS || Math.max(w, h) <= maxEdge)
				return image;
			hasAlpha = meta.hasAlpha;
		}
		const resized = sharp(image.data, {
			failOn: "none",
			limitInputPixels: MAX_INPUT_PIXELS,
		})
			.rotate()
			.resize({
				width: maxEdge,
				height: maxEdge,
				fit: "inside",
				withoutEnlargement: true,
			});
		const data = new Uint8Array(
			await (hasAlpha === false
				? resized.jpeg({ quality: 90 }).toBuffer()
				: resized.png({ compressionLevel: 1 }).toBuffer()),
		);
		return { ...image, data };
	} catch {
		return image;
	}
}
