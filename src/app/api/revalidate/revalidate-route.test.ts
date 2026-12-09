import assert from "node:assert/strict";
import test, { afterEach } from "node:test";
import { POST } from "./route";

const prevRevalidate = process.env.PHI_REVALIDATE_SECRET;
const prevSync = process.env.PHI_SYNC_SECRET;

afterEach(() => {
	if (prevRevalidate === undefined) delete process.env.PHI_REVALIDATE_SECRET;
	else process.env.PHI_REVALIDATE_SECRET = prevRevalidate;
	if (prevSync === undefined) delete process.env.PHI_SYNC_SECRET;
	else process.env.PHI_SYNC_SECRET = prevSync;
});

test("POST /api/revalidate refuses requests when unconfigured, unauthorized, or given invalid custom paths", async () => {
	delete process.env.PHI_REVALIDATE_SECRET;
	delete process.env.PHI_SYNC_SECRET;
	const unconfigured = await POST(
		new Request("http://localhost/api/revalidate", { method: "POST" }),
	);
	assert.equal(unconfigured.status, 404);

	process.env.PHI_REVALIDATE_SECRET = "top-secret-key";
	const noAuth = await POST(
		new Request("http://localhost/api/revalidate", { method: "POST" }),
	);
	assert.equal(noAuth.status, 401);

	const wrongAuth = await POST(
		new Request("http://localhost/api/revalidate", {
			method: "POST",
			headers: { authorization: "Bearer wrong" },
		}),
	);
	assert.equal(wrongAuth.status, 401);

	const badPaths = await POST(
		new Request("http://localhost/api/revalidate", {
			method: "POST",
			headers: {
				authorization: "Bearer top-secret-key",
				"content-type": "application/json",
			},
			body: JSON.stringify({ paths: ["no-leading-slash"] }),
		}),
	);
	assert.equal(badPaths.status, 400);
});
