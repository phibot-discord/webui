const FLUSH_HOPS = 4;

export function afterFlush(): Promise<void> {
	return new Promise((resolve) => {
		let left = FLUSH_HOPS;
		const hop = () => {
			left -= 1;
			if (left > 0) setImmediate(hop);
			else resolve();
		};
		setImmediate(hop);
	});
}
