export type GuideVideo = {
	id: "android" | "ipad";
	video: string;
	poster: string;
	width: number;
	height: number;
};

export const GUIDE_VIDEOS: GuideVideo[] = [
	{
		id: "android",
		video: "guide/phibot-save-android-a0d331d9ae.mp4",
		poster: "guide/phibot-save-android-316d2ce260.jpg",
		width: 720,
		height: 1564,
	},
	{
		id: "ipad",
		video: "guide/phibot-save-ipad-fcad9bfb25.mp4",
		poster: "guide/phibot-save-ipad-0b8437f78b.jpg",
		width: 1440,
		height: 992,
	},
];
