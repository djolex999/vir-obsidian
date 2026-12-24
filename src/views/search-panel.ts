import type { App } from "obsidian";
import type VirPlugin from "../main";
import type { VirQueryResult } from "../types";
import { VirAbortedError, VirNotFoundError } from "../vir-client";
import { describeVirError } from "../lib/errors";
import { facets, filterNotes, matchesFacets, type NoteEntry, type NoteFilter } from "../lib/note-index";
import { openPluginSettings } from "../lib/app-setting";
import { collectNotes, hitRow, openNote } from "./note-list";
import { renderEmptyState, renderResultRow } from "./result-row";

// Filters run on vir's answer, so ask for more than fits and cut afterwards.
const VIR_LIMIT = 30;
const SHOWN = 20;

/**
 * Two searches in one box: typing filters titles at once from Obsidian's cache,
 * Enter asks vir, which reads note contents and takes a few seconds.
 * Used by the sidebar tab and by the "Search vault" modal. Listeners sit on
 * elements the panel created, so they go away with its container.
 */
export class SearchPanel {
	private input!: HTMLInputElement;
	private categorySelect!: HTMLSelectElement;
	private projectSelect!: HTMLSelectElement;
	private statusEl!: HTMLElement;
	private listEl!: HTMLElement;

	private notes: NoteEntry[] = [];
	private hits: VirQueryResult[] | null = null;
	private error: unknown = null;
	private running: AbortController | null = null;

	constructor(
		private readonly app: App,
		private readonly plugin: VirPlugin,
		private readonly onOpenNote: () => void = () => {},
	) {}

	mount(container: HTMLElement): void {
		container.empty();
		this.input = container.createEl("input", {
			cls: "vir-search-input",
			attr: { type: "search", placeholder: "Search your notes…", "aria-label": "Search vir notes" },
		});
		const filters = container.createDiv({ cls: "vir-filters" });
		this.categorySelect = filters.createEl("select", { cls: "dropdown", attr: { "aria-label": "Filter by type" } });
		this.projectSelect = filters.createEl("select", { cls: "dropdown", attr: { "aria-label": "Filter by project" } });
		this.statusEl = container.createDiv({ cls: "vir-search-status", attr: { "aria-live": "polite" } });
		this.listEl = container.createDiv({ cls: "vir-search-results" });

		this.input.addEventListener("input", () => {
			this.reset();
			this.render();
		});
		this.input.addEventListener("keydown", (evt: KeyboardEvent) => {
			// isComposing: Enter that confirms an IME suggestion is not a search.
			if (evt.key !== "Enter" || evt.isComposing) return;
			evt.preventDefault();
			void this.askVir();
		});
		this.categorySelect.addEventListener("change", () => this.render());
		this.projectSelect.addEventListener("change", () => this.render());
		this.refresh();
	}

	/** Stop a running vir call. The panel can be mounted again afterwards. */
	unmount(): void {
		this.reset();
	}

	focus(): void {
		this.input.focus();
		this.input.select();
	}

	/** Redraw only if a vir note changed: a redraw loses the scroll position. */
	refreshIfChanged(): void {
		const notes = collectNotes(this.app, this.plugin.settings.minConfidence);
		if (JSON.stringify(notes) !== JSON.stringify(this.notes)) this.refresh(notes);
	}

	/** Re-read the vault's vir notes and redraw. */
	refresh(notes = collectNotes(this.app, this.plugin.settings.minConfidence)): void {
		this.notes = notes;
		const { categories, projects } = facets(this.notes);
		fillSelect(this.categorySelect, "All types", categories);
		fillSelect(this.projectSelect, "All projects", projects);
		this.render();
	}

	private filter(): NoteFilter {
		return {
			text: this.input.value.trim(),
			category: this.categorySelect.value,
			project: this.projectSelect.value,
		};
	}

	private reset(): void {
		this.running?.abort();
		this.running = null;
		this.hits = null;
		this.error = null;
	}

	private async askVir(): Promise<void> {
		const { text } = this.filter();
		if (text.length === 0) return;
		this.reset();
		const run = new AbortController();
		this.running = run;
		this.render();
		try {
			const hits = await this.plugin.client.query(text, VIR_LIMIT, run.signal);
			if (this.running !== run) return;
			this.hits = hits;
		} catch (err) {
			if (err instanceof VirAbortedError || this.running !== run) return;
			this.error = err;
		}
		this.running = null;
		this.render();
	}

	private render(): void {
		this.listEl.empty();
		const filter = this.filter();
		if (this.hits) {
			this.renderHits(this.hits, filter);
			return;
		}

		const limit = filter.text ? 50 : this.plugin.settings.recentCount;
		const notes = filterNotes(this.notes, filter, limit);
		if (this.error !== null) {
			this.statusEl.setText(`${describeVirError(this.error).replace(/\.$/, "")}. Showing title matches.`);
		} else if (this.running) {
			this.statusEl.setText("Asking vir… title matches so far:");
		} else {
			this.statusEl.setText(filter.text ? "Title matches. Press Enter to search inside notes." : "Newest notes");
		}
		if (this.error instanceof VirNotFoundError) {
			const link = this.statusEl.createEl("a", { text: " Open settings", href: "#" });
			link.addEventListener("click", (evt) => {
				evt.preventDefault();
				openPluginSettings(this.app, this.plugin.manifest.id);
			});
		}

		if (notes.length === 0) {
			renderEmptyState(
				this.listEl,
				this.notes.length === 0
					? "No vir notes in this vault yet."
					: filter.text
						? "No title matches."
						: "No notes match these filters.",
			);
			return;
		}
		for (const n of notes) {
			renderResultRow(this.listEl, { ...n, onClick: () => this.open(n.path) });
		}
	}

	private renderHits(hits: VirQueryResult[], filter: NoteFilter): void {
		// Keep vir's order: it is ranked and diversified.
		const shown = hits.filter((h) => matchesFacets(h, filter)).slice(0, SHOWN);
		if (shown.length === 0) {
			this.statusEl.setText("Results from vir");
			renderEmptyState(
				this.listEl,
				hits.length === 0 ? "vir found nothing for this." : `The filters hide all ${hits.length} results.`,
			);
			return;
		}
		this.statusEl.setText(`${shown.length} ${shown.length === 1 ? "result" : "results"} from vir, best first`);
		for (const h of shown) {
			renderResultRow(
				this.listEl,
				hitRow(this.app, h, this.plugin.settings.minConfidence, () => this.open(h.path)),
			);
		}
	}

	private open(path: string): void {
		openNote(this.app, path);
		this.onOpenNote();
	}
}

/** Rebuild the options and keep the choice, unless it no longer exists. */
function fillSelect(select: HTMLSelectElement, all: string, options: [string, number][]): void {
	const chosen = select.value;
	select.empty();
	select.createEl("option", { text: all, value: "" });
	for (const [value, count] of options) select.createEl("option", { text: `${value} (${count})`, value });
	select.value = options.some(([value]) => value === chosen) ? chosen : "";
}
