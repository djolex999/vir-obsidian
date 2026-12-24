import { App, Debouncer, debounce } from "obsidian";
import type VirPlugin from "../main";
import type { VirQueryResult } from "../types";
import { VirAbortedError, VirNotFoundError } from "../vir-client";
import { buildQueryText } from "../lib/query-text";
import { describeVirError } from "../lib/errors";
import { openPluginSettings } from "../lib/app-setting";
import { findNote, hitRow, openNote } from "./note-list";
import { renderEmptyState, renderResultRow } from "./result-row";

const CACHE_MS = 10 * 60_000;
const CACHE_MAX = 50;

/**
 * Each lookup costs a few seconds, so the tab asks only while it is visible and
 * only when the note changed, drops a lookup you moved on from, and remembers
 * answers for ten minutes.
 */
export class RelatedTab {
	private container!: HTMLElement;
	private visible = false;
	private running: AbortController | null = null;
	/** The query whose results are on screen or loading. */
	private current: string | null = null;
	private readonly cache = new Map<string, { at: number; hits: VirQueryResult[] }>();
	private readonly debouncedRefresh: Debouncer<[], void>;

	constructor(
		private readonly app: App,
		private readonly plugin: VirPlugin,
	) {
		this.debouncedRefresh = debounce(() => void this.refresh(), 500, true);
	}

	mount(container: HTMLElement): void {
		this.container = container;
	}

	unmount(): void {
		this.setVisible(false);
	}

	setVisible(visible: boolean): void {
		if (visible === this.visible) return;
		this.visible = visible;
		if (visible) {
			void this.refresh();
			return;
		}
		this.debouncedRefresh.cancel();
		if (this.running) {
			this.running.abort();
			this.running = null;
			this.current = null;
		}
	}

	onNoteChange(): void {
		// isShown: the tab can be selected inside a collapsed sidebar.
		if (this.visible && this.container.isShown() && this.plugin.settings.autoSurface) this.debouncedRefresh();
	}

	/** Ask vir again even if the answer is remembered ("Surface related notes"). */
	forceRefresh(): void {
		void this.refresh(true);
	}

	private async refresh(force = false): Promise<void> {
		const file = this.app.workspace.getActiveFile();
		if (!file || file.extension !== "md") {
			this.running?.abort();
			this.running = null;
			this.current = null;
			this.container.empty();
			renderEmptyState(this.container, "Open a note to see what vir knows about it.");
			return;
		}

		const run = new AbortController();
		const text = buildQueryText(file.basename, await this.app.vault.cachedRead(file));
		// The note may have changed, or the tab closed, while the file was read.
		if (!this.visible || this.app.workspace.getActiveFile() !== file) return;
		if (!force && text === this.current) return;

		this.running?.abort();
		this.running = null;
		this.current = text;

		const cached = this.cache.get(text);
		if (!force && cached && Date.now() - cached.at < CACHE_MS) {
			this.renderHits(cached.hits, file.path);
			return;
		}

		this.running = run;
		this.container.empty();
		this.container.createDiv({ cls: "vir-empty", text: `Finding notes related to ${file.basename}…` });
		try {
			// One extra: the note itself is usually the best match and is dropped.
			const hits = await this.plugin.client.query(text, this.plugin.settings.relatedLimit + 1, run.signal);
			if (this.running !== run) return;
			this.remember(text, hits);
			this.renderHits(hits, file.path);
		} catch (err) {
			if (err instanceof VirAbortedError || this.running !== run) return;
			// Not remembered, so coming back to this note tries again.
			this.current = null;
			this.container.empty();
			renderEmptyState(
				this.container,
				describeVirError(err),
				err instanceof VirNotFoundError
					? { label: "Open settings", onClick: () => openPluginSettings(this.app, this.plugin.manifest.id) }
					: { label: "Try again", onClick: () => this.forceRefresh() },
			);
		}
		this.running = null;
	}

	private remember(text: string, hits: VirQueryResult[]): void {
		this.cache.delete(text);
		this.cache.set(text, { at: Date.now(), hits });
		const oldest = this.cache.keys().next().value;
		if (this.cache.size > CACHE_MAX && oldest !== undefined) this.cache.delete(oldest);
	}

	private renderHits(hits: VirQueryResult[], activePath: string): void {
		this.container.empty();
		// Preserve vir's MMR order. Low confidence is dimmed by hitRow, not hidden.
		const shown = hits
			.filter((h) => findNote(this.app, h.path)?.path !== activePath)
			.slice(0, this.plugin.settings.relatedLimit);
		if (shown.length === 0) {
			renderEmptyState(this.container, "No related notes found.");
			return;
		}
		for (const h of shown) {
			renderResultRow(
				this.container,
				hitRow(this.app, h, this.plugin.settings.minConfidence, () => openNote(this.app, h.path)),
			);
		}
	}
}
