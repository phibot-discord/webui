const SHARE_MAX_PIXELS = 16_777_216;
const SHARE_JPEG_QUALITY = 0.92;
const JPEG = "image/jpeg";

const EXTENSIONS: Readonly<Record<string, string>> = {
	"image/jpeg": ".jpg",
	"image/png": ".png",
	"image/webp": ".webp",
	"image/avif": ".avif",
	"image/gif": ".gif",
};

type Surface = {
	context: OffscreenCanvasRenderingContext2D | CanvasRenderingContext2D | null;
	encode: () => Promise<Blob | null>;
	release: () => void;
};

export function shareFileName(name: string, type: string): string {
	const ext = EXTENSIONS[type];
	if (!ext) return name;
	return `${name.replace(/\.(jpe?g|png|webp|avif|gif)$/i, "")}${ext}`;
}

function surface(width: number, height: number): Surface {
	if (typeof OffscreenCanvas === "function") {
		const canvas = new OffscreenCanvas(width, height);
		return {
			context: canvas.getContext("2d"),
			encode: () =>
				canvas.convertToBlob({ type: JPEG, quality: SHARE_JPEG_QUALITY }),
			release: () => {
				canvas.width = 0;
				canvas.height = 0;
			},
		};
	}
	const canvas = document.createElement("canvas");
	canvas.width = width;
	canvas.height = height;
	return {
		context: canvas.getContext("2d"),
		encode: () =>
			new Promise((resolve) => {
				canvas.toBlob(resolve, JPEG, SHARE_JPEG_QUALITY);
			}),
		release: () => {
			canvas.width = 0;
			canvas.height = 0;
		},
	};
}

async function encodeJpeg(
	bitmap: ImageBitmap,
	width: number,
	height: number,
): Promise<Blob | undefined> {
	const canvas = surface(width, height);
	try {
		const context = canvas.context;
		if (!context) return undefined;
		context.fillStyle = "#000";
		context.fillRect(0, 0, width, height);
		context.drawImage(bitmap, 0, 0);
		const out = await canvas.encode();
		return out && out.type === JPEG && out.size > 0 ? out : undefined;
	} finally {
		canvas.release();
	}
}

async function toJpeg(blob: Blob): Promise<Blob | undefined> {
	if (typeof createImageBitmap !== "function") return undefined;
	const bitmap = await createImageBitmap(blob);
	try {
		const { width, height } = bitmap;
		if (width < 1 || height < 1 || width * height > SHARE_MAX_PIXELS) {
			return undefined;
		}
		return await encodeJpeg(bitmap, width, height);
	} finally {
		bitmap.close();
	}
}

export async function prepareShareImage(
	blobUrl: string,
	name: string,
): Promise<File> {
	const blob = await (await fetch(blobUrl)).blob();
	const jpeg =
		blob.type === JPEG ? blob : await toJpeg(blob).catch(() => undefined);
	if (jpeg) {
		return new File([jpeg], shareFileName(name, JPEG), { type: JPEG });
	}
	return new File([blob], shareFileName(name, blob.type), { type: blob.type });
}
