import { flushSync } from "react-dom";

const NAME = "morph";

type Transition = { finished: Promise<void> };
type Start = (update: () => void) => Transition;

function starter(): Start | undefined {
	if (typeof document === "undefined") return undefined;
	if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
		return undefined;
	}
	const start = (document as Document & { startViewTransition?: Start })
		.startViewTransition;
	return start ? start.bind(document) : undefined;
}

export function morph(
	from: Element | null | undefined,
	update: () => void,
	to: () => Element | null | undefined,
): void {
	const start = starter();
	if (!(from instanceof HTMLElement) || !start) {
		update();
		return;
	}
	const root = document.documentElement;
	root.dataset.morph = "";
	from.style.viewTransitionName = NAME;
	let target: HTMLElement | undefined;
	const done = () => {
		from.style.viewTransitionName = "";
		if (target) target.style.viewTransitionName = "";
		delete root.dataset.morph;
	};
	try {
		start(() => {
			from.style.viewTransitionName = "";
			flushSync(update);
			const next = to();
			if (next instanceof HTMLElement) {
				next.style.viewTransitionName = NAME;
				target = next;
			}
		}).finished.then(done, done);
	} catch {
		done();
		update();
	}
}
