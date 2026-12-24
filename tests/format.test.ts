import { describe, it, expect } from "vitest";
import { relativeTime, categoryColor, verdictColor } from "../src/lib/format";
import { VIR_CATEGORIES } from "../src/lib/frontmatter";

const NOW = Date.parse("2026-05-27T12:00:00.000Z");

describe("relativeTime", () => {
	it("returns 'unknown' for null/undefined/invalid", () => {
		expect(relativeTime(null, NOW)).toBe("unknown");
		expect(relativeTime(undefined, NOW)).toBe("unknown");
		expect(relativeTime("not-a-date", NOW)).toBe("unknown");
	});
	it("returns 'just now' under a minute", () => {
		expect(relativeTime("2026-05-27T11:59:30.000Z", NOW)).toBe("just now");
	});
	it("formats minutes / hours / days", () => {
		expect(relativeTime("2026-05-27T11:30:00.000Z", NOW)).toBe("30m ago");
		expect(relativeTime("2026-05-27T09:00:00.000Z", NOW)).toBe("3h ago");
		expect(relativeTime("2026-05-24T12:00:00.000Z", NOW)).toBe("3d ago");
	});
	it("formats months and years", () => {
		expect(relativeTime("2026-03-28T12:00:00.000Z", NOW)).toBe("2mo ago");
		expect(relativeTime("2024-05-27T12:00:00.000Z", NOW)).toBe("2y ago");
	});
});

describe("categoryColor", () => {
	it("maps known categories", () => {
		expect(categoryColor("gotcha")).toBe("var(--color-red)");
		expect(categoryColor("pattern")).toBe("var(--color-blue)");
	});
	it("falls back for unknown", () => {
		expect(categoryColor("nope")).toBe("var(--text-muted)");
	});
	it("gives 'topic' its own distinct, non-muted color", () => {
		const topic = categoryColor("topic");
		expect(topic).toBe("var(--color-cyan)");
		expect(topic).not.toBe("var(--text-muted)");
		for (const c of ["pattern", "gotcha", "decision", "tool", "article"]) {
			expect(categoryColor(c)).not.toBe(topic);
		}
	});
	it("gives 'pdf' its own distinct, non-muted color (sibling of article — not the same)", () => {
		const pdf = categoryColor("pdf");
		expect(pdf).not.toBe("var(--text-muted)");
		expect(pdf).not.toBe(categoryColor("article"));
		for (const c of ["pattern", "gotcha", "decision", "tool", "article", "topic"]) {
			expect(categoryColor(c)).not.toBe(pdf);
		}
	});
});

describe("categoryColor covers every category", () => {
	it("gives each one a color of its own, none muted", () => {
		const colors = VIR_CATEGORIES.map(categoryColor);
		expect(colors).not.toContain("var(--text-muted)");
		expect(new Set(colors).size).toBe(VIR_CATEGORIES.length);
	});
});

describe("verdictColor", () => {
	it("maps each verdict to a distinct color, muted for unknown", () => {
		expect(verdictColor("reject")).toBe("var(--color-red)");
		expect(verdictColor("merge")).toBe("var(--color-orange)");
		expect(verdictColor("verify")).toBe("var(--color-yellow)");
		expect(verdictColor("keep")).toBe("var(--text-muted)");
	});
});
