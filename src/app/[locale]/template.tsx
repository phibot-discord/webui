import { type ReactNode, ViewTransition } from "react";

const ENTER = { shared: "none", default: "page-in" };
const EXIT = { shared: "none", default: "page-out" };

export default function Template({ children }: { children: ReactNode }) {
	return (
		<ViewTransition enter={ENTER} exit={EXIT} default="none">
			{children}
		</ViewTransition>
	);
}
