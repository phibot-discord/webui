import sharp from "sharp";
import { evictToBudget } from "@/phi/lib/lru";
import { poolAll } from "../pool";

/** Song tiles are ~95px CSS (~190px at 2×). 640px is still oversampled */
export const TILE_MAX_EDGE = 640;
/** Blurred backgrounds already sit around 1800px and cover the full card */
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
	format: "png" | "webp";
};

/** Fast header sniff for PNG & static WebP so already-fitted images skip sharp() entirely */
export function sniffImageSize(data: Uint8Array): SniffedImage | undefined {
	const len = data.byteLength;
	// PNG: 8-byte signature + 4-byte length + "IHDR" + 4-byte BE width + 4-byte BE height
	if (
		len >= 24 &&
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
		if (width > 0 && height > 0) return { width, height, format: "png" };
		return undefined;
	}

	// WebP: "RIFF" + 4-byte size + "WEBP" + chunk FourCC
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
		// VP8X (extended; skip animated flag 0x02 so animated WebP falls through to sharp)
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
		// VP8L (lossless)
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
		// VP8  (lossy keyframe)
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

/** Jackets are shared by every card; keyed by src + byte length (disk assets are immutable per stamp) */
const fitted = new Map<string, Uint8Array>();
const FITTED_MAX_BYTES = 64 * 1024 * 1024;
let fittedBytes = 0;

/** Inline `data:` images are unique per card (radar plot), so not worth keeping */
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
		if (key) rememberFitted(key, done.data);
		out[i] = done;
	});
	return out;
}

async function fitOne(image: PaintImage): Promise<PaintImage> {
	const maxEdge = maxEdgeFor(image.src);
	const fast = sniffImageSize(image.data);
	if (fast && Math.max(fast.width, fast.height) <= maxEdge) return image;
	try {
		if (!fast) {
			const meta = await sharp(image.data, { failOn: "none" }).metadata();
			if (meta.format === "svg" || meta.format === "gif") return image;
			const w = meta.width ?? 0;
			const h = meta.height ?? 0;
			if (!w || !h || Math.max(w, h) <= maxEdge) return image;
		}
		const data = new Uint8Array(
			await sharp(image.data, { failOn: "none" })
				.rotate()
				.resize({
					width: maxEdge,
					height: maxEdge,
					fit: "inside",
					withoutEnlargement: true,
				})
				.png({ compressionLevel: 1 })
				.toBuffer(),
		);
		return { ...image, data };
	} catch {
		return image;
	}
}
