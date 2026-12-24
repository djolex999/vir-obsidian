import { describe, expect, it } from "vitest";
import { facets, filterNotes, type NoteEntry } from "../src/lib/note-index";

const n = (path: string, category: NoteEntry["category"], title: string, project?: string, date?: string): NoteEntry => ({
	path,
	category,
	title,
	project,
	date,
	dimmed: false,
	verified: false,
});

const notes = [
	n("gotchas/a.md", "gotcha", "Refresh token rotation", "vir", "2026-12-01"),
	n("captures/b.md", "capture", "Čuvanje đaka", undefined, "2026-12-08"),
	n("patterns/c.md", "pattern", "Token bucket", "popis", "2026-11-01"),
	n("topics/d.md", "topic", "Undated"),
];
const none = { text: "", category: "", project: "" };

describe("filterNotes", () => {
	it("lists newest first, undated last, when nothing is typed", () => {
		expect(filterNotes(notes, none, 10).map((x) => x.path)).toEqual([
			"captures/b.md",
			"gotchas/a.md",
			"patterns/c.md",
			"topics/d.md",
		]);
	});
	it("filters before it cuts, so an old note of a rare type is not lost", () => {
		expect(filterNotes(notes, { ...none, category: "pattern" }, 1).map((x) => x.path)).toEqual(["patterns/c.md"]);
	});
	it("needs every word, in the title or the project, in any order", () => {
		expect(filterNotes(notes, { ...none, text: "vir TOKEN" }, 10).map((x) => x.path)).toEqual(["gotchas/a.md"]);
		expect(filterNotes(notes, { ...none, text: "token zzz" }, 10)).toEqual([]);
	});
	it("matches Serbian letters typed without diacritics", () => {
		expect(filterNotes(notes, { ...none, text: "cuvanje djaka" }, 10)).toHaveLength(1);
		expect(filterNotes(notes, { ...none, text: "čuvanje đaka" }, 10)).toHaveLength(1);
	});
	it("combines the project filter with the type filter", () => {
		expect(filterNotes(notes, { ...none, category: "gotcha", project: "popis" }, 10)).toEqual([]);
	});
});

describe("facets", () => {
	it("counts only the types and projects that exist", () => {
		const f = facets(notes);
		expect(f.categories).toEqual([
			["pattern", 1],
			["gotcha", 1],
			["topic", 1],
			["capture", 1],
		]);
		expect(f.projects).toEqual([
			["popis", 1],
			["vir", 1],
		]);
	});
});
