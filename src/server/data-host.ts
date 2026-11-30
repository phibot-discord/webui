import { kvKey } from "@/phi/lib/const";
import type { PhiRuntime } from "@/phi/lib/runtime";
import { bootPhiRuntime } from "@/phi/lib/runtime";
import {
	getBoundToken,
	getToken,
	loadSaveByToken,
	updateSave,
} from "@/phi/lib/saves";
import { loadWebConfig } from "./config";
import { freshHooks } from "./fresh-cookie";
import { connectKv, type KvStore } from "./kv";
import { logger } from "./logger";
import type { Kv } from "./sdk";

const dataLib = {
	loadSaveByToken,
	updateSave,
	getToken,
	getBoundToken,
};

export type DataHost = {
	db: Kv;
	store: KvStore;
	rt: PhiRuntime;
	lib: typeof dataLib;
};

type GlobalData = typeof globalThis & {
	__phiDataHost?: Promise<DataHost>;
};

export function getDataHost(): Promise<DataHost> {
	const g = globalThis as GlobalData;
	if (!g.__phiDataHost) {
		g.__phiDataHost = bootData().catch((err) => {
			g.__phiDataHost = undefined;
			throw err;
		});
	}
	return g.__phiDataHost;
}

export function hostLib(store: Pick<KvStore, "pointed">): typeof dataLib {
	return {
		...dataLib,
		getBoundToken: async (rt, userId) =>
			(await store.pointed(kvKey("userToken", userId)))
				? getToken(rt, userId)
				: getBoundToken(rt, userId),
	};
}

async function bootData(): Promise<DataHost> {
	const config = loadWebConfig();
	const { store, db } = await connectKv(config.kv, undefined, freshHooks());

	const rt = bootPhiRuntime(store);
	logger.ok("data host (kv only)");
	return { db, store, rt, lib: hostLib(store) };
}
