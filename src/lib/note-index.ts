import type { VirCategory } from "../types";
import { VIR_CATEGORIES } from "./frontmatter";

export interface NoteEntry {
	path: string;
	category: VirCategory;
	title: string;
	project?: string;
	date?: string;
	verified: boolean;
	dimmed: boolean;
}

export interface NoteFilter {
	text: string;
	/** "" means any. */
	category: string;
	project: string;
}

function fold(s: string): string {
	return s
		.toLowerCase()
		.replace(/đ/g, "dj")
		.normalize("NFD")
		.replace(/\p{M}/gu, "");
}

export function matchesFacets(
	note: { category: string; project?: string | null },
	filter: Pick<NoteFilter, "category" | "project">,
): boolean {
	return (
		(filter.category === "" || note.category === filter.category) &&
		(filter.project === "" || note.project === filter.project)
	);
}

export function filterNotes(notes: readonly NoteEntry[], filter: NoteFilter, limit: number): NoteEntry[] {
	const words = fold(filter.text).split(/\s+/).filter(Boolean);
	const time = (n: NoteEntry): number => Date.parse(n.date ?? "") || 0;
	return notes
		.filter((n) => {
			if (!matchesFacets(n, filter)) return false;
			const hay = fold(`${n.title} ${n.project ?? ""}`);
			return words.every((w) => hay.includes(w));
		})
		.sort((a, b) => time(b) - time(a))
		.slice(0, limit);
}

/** The types and projects that exist in the vault, with counts, for the filter menus. */
export function facets(notes: readonly NoteEntry[]): {
	categories: [string, number][];
	projects: [string, number][];
} {
	const byCategory = new Map<string, number>();
	const byProject = new Map<string, number>();
	for (const n of notes) {
		byCategory.set(n.category, (byCategory.get(n.category) ?? 0) + 1);
		if (n.project) byProject.set(n.project, (byProject.get(n.project) ?? 0) + 1);
	}
	return {
		categories: VIR_CATEGORIES.flatMap((c): [string, number][] => {
			const count = byCategory.get(c);
			return count === undefined ? [] : [[c, count]];
		}),
		projects: [...byProject].sort(([a], [b]) => a.localeCompare(b)),
	};
}
