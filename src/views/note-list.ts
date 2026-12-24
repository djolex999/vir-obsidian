import { App, Notice, TFile } from "obsidian";
import type { VirQueryResult } from "../types";
import type { NoteEntry } from "../lib/note-index";
import { extractVirMeta, isArchivedPath, isLowConfidence, slugTitle, titleFromFrontmatter } from "../lib/frontmatter";
import { cleanPreview } from "../lib/preview";
import type { RowData } from "./result-row";

/** Every vir note in the vault, read from Obsidian's own cache (no vir call). */
export function collectNotes(app: App, minConfidence: number): NoteEntry[] {
	const notes: NoteEntry[] = [];
	for (const file of app.vault.getMarkdownFiles()) {
		if (isArchivedPath(file.path)) continue;
		const meta = extractVirMeta(app.metadataCache.getFileCache(file)?.frontmatter);
		if (!meta) continue;
		notes.push({
			path: file.path,
			category: meta.category,
			title: meta.title ?? slugTitle(file.path),
			project: meta.project,
			date: meta.date,
			verified: meta.verified,
			dimmed: isLowConfidence(meta, minConfidence),
		});
	}
	return notes;
}

/**
 * The file behind a path vir returned. vir's paths start at its output folder,
 * so when the open vault is a parent of that folder, match on the end instead.
 */
export function findNote(app: App, path: string): TFile | null {
	const exact = app.vault.getAbstractFileByPath(path);
	if (exact instanceof TFile) return exact;
	return app.vault.getMarkdownFiles().find((f) => f.path.endsWith(`/${path}`)) ?? null;
}

export function openNote(app: App, path: string): void {
	const file = findNote(app, path);
	if (file) void app.workspace.getLeaf(false).openFile(file, { active: true });
	else new Notice(`Vir: ${path} is not in this vault`);
}

/** A `vir query` hit as a row: the title and ✓ come from the note itself, the wire has neither. */
export function hitRow(app: App, hit: VirQueryResult, minConfidence: number, onOpen: () => void): RowData {
	const file = findNote(app, hit.path);
	const fm = file ? app.metadataCache.getFileCache(file)?.frontmatter : undefined;
	const title = titleFromFrontmatter(fm) ?? slugTitle(hit.path);
	const verified = fm?.["verified"] === true;
	return {
		title,
		category: hit.category,
		project: hit.project ?? undefined,
		date: hit.date || extractVirMeta(fm)?.date,
		verified,
		dimmed: isLowConfidence({ confidence: hit.confidence, verified }, minConfidence),
		preview: cleanPreview(hit.preview, title),
		score: hit.score,
		onClick: onOpen,
	};
}
