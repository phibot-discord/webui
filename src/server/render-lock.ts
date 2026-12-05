export class Semaphore {
	private active = 0;
	private readonly wait: Array<() => void> = [];

	constructor(private readonly max: number) {}

	async run<T>(fn: () => Promise<T>, signal?: AbortSignal): Promise<T> {
		signal?.throwIfAborted();
		while (this.active >= this.max) {
			await new Promise<void>((resolve, reject) => {
				const wake = () => {
					signal?.removeEventListener("abort", onAbort);
					resolve();
				};
				const onAbort = () => {
					const i = this.wait.indexOf(wake);
					if (i >= 0) this.wait.splice(i, 1);
					reject(signal?.reason);
				};
				this.wait.push(wake);
				signal?.addEventListener("abort", onAbort, { once: true });
			});
		}
		this.active += 1;
		try {
			return await fn();
		} finally {
			this.active -= 1;
			this.wait.shift()?.();
		}
	}

	get busy(): number {
		return this.active;
	}

	get queued(): number {
		return this.wait.length;
	}
}

export function withTimeout<T>(
	promise: Promise<T>,
	ms: number,
	label: string,
	controller?: AbortController,
): Promise<T> {
	return new Promise((resolve, reject) => {
		const t = setTimeout(() => {
			const err = new Error(`${label} timed out after ${ms}ms`);
			controller?.abort(err);
			reject(err);
		}, ms);
		promise.then(
			(value) => {
				clearTimeout(t);
				resolve(value);
			},
			(err) => {
				clearTimeout(t);
				reject(err);
			},
		);
	});
}

export const renderLock = new Semaphore(2);

type SharedJob<T> = {
	promise: Promise<T>;
	controller: AbortController;
	waiters: number;
};

export class SharedInflight<T> {
	private readonly jobs = new Map<string, SharedJob<T>>();

	async run(
		key: string,
		signal: AbortSignal | undefined,
		fn: (sharedSignal: AbortSignal) => Promise<T>,
	): Promise<{ value: T; joined: boolean }> {
		let entry = this.jobs.get(key);
		const joined = entry != null;
		if (!entry) {
			const controller = new AbortController();
			const created: SharedJob<T> = {
				controller,
				waiters: 0,
				promise: Promise.resolve().then(() => fn(controller.signal)),
			};
			created.promise = created.promise.finally(() => {
				if (this.jobs.get(key) === created) this.jobs.delete(key);
			});
			entry = created;
			this.jobs.set(key, entry);
		}
		entry.waiters += 1;
		let dropped = false;
		const drop = () => {
			if (dropped) return;
			dropped = true;
			entry.waiters -= 1;
			if (entry.waiters <= 0) entry.controller.abort();
		};
		if (signal) {
			if (signal.aborted) drop();
			else signal.addEventListener("abort", drop, { once: true });
		}
		try {
			return { value: await entry.promise, joined };
		} finally {
			signal?.removeEventListener("abort", drop);
		}
	}
}
