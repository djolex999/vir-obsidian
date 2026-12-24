import { describe, expect, it } from "vitest";
import { describeVirError } from "../src/lib/errors";
import { VirCLIError, VirNotFoundError, VirTimeoutError } from "../src/vir-client";

describe("describeVirError", () => {
	it("names a missing binary", () => {
		expect(describeVirError(new VirNotFoundError())).toContain("wasn't found");
	});
	it("says a timeout is a timeout", () => {
		expect(describeVirError(new VirTimeoutError())).toContain("too long");
	});
	it("recognizes a native module built for another Node version", () => {
		const e = new VirCLIError("vir exited with code 1", "was compiled against ... NODE_MODULE_VERSION 127", 1);
		expect(describeVirError(e)).toContain("different Node version");
	});
	it("passes on the message vir sent", () => {
		expect(describeVirError(new VirCLIError("vault path not found: /x", "", 1, "no_vault"))).toBe("vault path not found: /x");
	});
	it("falls back to the last stderr line when vir only gave an exit code", () => {
		expect(describeVirError(new VirCLIError("vir exited with code 127", "noise\nenv: node: No such file\n", 127))).toBe(
			"vir exited with code 127: env: node: No such file",
		);
	});
});
