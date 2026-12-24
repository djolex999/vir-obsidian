import { describe, expect, it } from "vitest";
import { cleanPreview } from "../src/lib/preview";

describe("cleanPreview", () => {
	it("drops the project/category header and the Summary heading", () => {
		expect(cleanPreview("Project: [[vir]] Category: [[gotcha]] ## Summary The `db` was **locked**.", "x")).toBe(
			"The db was locked.",
		);
	});
	it("drops a leading heading that repeats the title", () => {
		expect(cleanPreview("# Video by someone Three cooking tips", "Video by someone")).toBe("Three cooking tips");
	});
	it("drops the comment vir puts on insights and unwraps links", () => {
		expect(cleanPreview("<!-- Only the **Rule:** line --> **Rule:** See [[a-b|the note]] and [docs](http://x)", "x")).toBe(
			"Rule: See the note and docs",
		);
	});
	it("returns an empty string for an empty body", () => {
		expect(cleanPreview("", "x")).toBe("");
	});
});
