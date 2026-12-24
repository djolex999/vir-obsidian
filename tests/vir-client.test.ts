import { describe, it, expect } from "vitest";
import { resolve } from "path";
import { VirAbortedError, VirClient, VirNotFoundError, VirTimeoutError, VirCLIError } from "../src/vir-client";

// vir-client's run() uses window.setTimeout/window.clearTimeout (Obsidian's
// popout-window timer rule). Vitest runs in Node, which has no `window` — alias it
// to globalThis so those timer calls resolve. (Obsidian's renderer always has one.)
const globalWithWindow = globalThis as unknown as { window?: unknown };
if (!globalWithWindow.window) globalWithWindow.window = globalThis;

const fx = (name: string): string => resolve(__dirname, "fixtures", name);

describe("VirClient", () => {
	it("query parses JSON and preserves CLI order (no score re-sort)", async () => {
		const client = new VirClient(fx("fake-vir-ok.mjs"));
		const results = await client.query("hi", 3);
		expect(results.map((r) => r.path)).toEqual(["a.md", "b.md", "c.md"]);
		expect(results[2].project).toBeUndefined();
	});

	it("doctor parses JSON", async () => {
		const client = new VirClient(fx("fake-vir-ok.mjs"));
		const d = await client.doctor();
		expect(d.daemon).toBe("ok");
		expect(d.ollama.model).toBe("nomic-embed-text");
	});

	it("throws VirNotFoundError when the binary does not exist", async () => {
		const client = new VirClient("/nonexistent/path/vir-xyz");
		await expect(client.doctor()).rejects.toBeInstanceOf(VirNotFoundError);
	});

	it("throws VirCLIError carrying payload.error on non-zero exit", async () => {
		const client = new VirClient(fx("fake-vir-error.mjs"));
		const err = await client.query("hi", 3).catch((e: unknown) => e);
		expect(err).toBeInstanceOf(VirCLIError);
		expect((err as VirCLIError).message).toBe("vir daemon unreachable");
		expect((err as VirCLIError).exitCode).toBe(1);
	});

	it("throws VirCLIError on unparseable JSON", async () => {
		const client = new VirClient(fx("fake-vir-badjson.mjs"));
		await expect(client.doctor()).rejects.toBeInstanceOf(VirCLIError);
	});

	it("throws VirTimeoutError when the call exceeds the timeout", async () => {
		const client = new VirClient(fx("fake-vir-slow.mjs"), { queryTimeoutMs: 100 });
		await expect(client.query("hi", 3)).rejects.toBeInstanceOf(VirTimeoutError);
	});

	it("stops the child when the caller aborts", async () => {
		const client = new VirClient(fx("fake-vir-slow.mjs"));
		const ctl = new AbortController();
		const t0 = Date.now();
		const pending = client.query("hi", 3, ctl.signal);
		ctl.abort();
		await expect(pending).rejects.toBeInstanceOf(VirAbortedError);
		expect(Date.now() - t0).toBeLessThan(1500);
	});

	it("prepends the binary's own directory to PATH (so node-shebang CLIs resolve)", async () => {
		const client = new VirClient(fx("fake-vir-echo-path.mjs"));
		const results = await client.query("hi", 1);
		expect(results[0].path).toBe("DIR_IN_PATH");
	});

	it("reviewQueue parses the queue", async () => {
		const q = await new VirClient(fx("fake-vir-review.mjs")).reviewQueue();
		expect(q.items[0]?.verdict).toBe("reject");
		expect(q.counts).toEqual({ unaudited: 3, stale: 1 });
	});

	it("review passes the target as one --action=<path> token, leading dash and spaces intact", async () => {
		const res = await new VirClient(fx("fake-vir-review.mjs")).review("approve", "patterns/-odd name.md");
		expect(res).toEqual({ action: "approve", path: "patterns/-odd name.md", sessionId: "sid" });
	});

	it("review surfaces the error kind on VirCLIError", async () => {
		const err = await new VirClient(fx("fake-vir-review.mjs"))
			.review("reject", "patterns/BUSY.md")
			.catch((e: unknown) => e);
		expect(err).toBeInstanceOf(VirCLIError);
		expect((err as VirCLIError).kind).toBe("busy");
	});
});
