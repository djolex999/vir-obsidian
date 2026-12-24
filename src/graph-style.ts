import { TFile, type App, type ItemView, type View } from "obsidian";
import { extractVirMeta } from "./lib/frontmatter";
import { GRAPH_KINDS, layoutGraph, type GraphKind, type GraphLayout, type GraphNote } from "./lib/graph-layout";
import { graphTitle, prepareGraph, type GraphNodes } from "./lib/graph-notes";

export type GraphStyleMode = "auto" | "on" | "off";

// Obsidian has no public API for the graph view. These are the parts of its
// renderer we touch (checked on 1.16.2); isGraphView() verifies them, and any
// failure puts the normal graph back.
interface Rgba {
	a: number;
	rgb: number;
}
interface PixiObject {
	x: number;
	y: number;
	alpha: number;
	zIndex: number;
	renderable: boolean;
	eventMode: string;
	parent: PixiContainer | null;
	scale: { set(n: number): void };
	destroy(): void;
}
interface PixiContainer {
	addChild(o: PixiObject): void;
	removeChild(o: PixiObject): void;
}
interface PixiText extends PixiObject {
	anchor: { set(x: number, y: number): void };
	resolution: number;
}
interface Pixi {
	Text: new (text: string, style: Record<string, unknown>) => PixiText;
}
interface GraphNode {
	id: string;
	x: number;
	y: number;
	fx: number | null;
	fy: number | null;
	weight: number;
	color: Rgba | null;
	text: PixiObject | null;
	getSize(): number;
	getDisplayText(): string;
	getTextStyle(): Record<string, unknown>;
	render(): void;
	clearGraphics(): void;
}
interface GraphRenderer {
	nodes: GraphNode[];
	dragNode: GraphNode | null;
	hanger: PixiContainer | null;
	colors: Record<string, Rgba>;
	scale: number;
	textAlpha: number;
	targetScale: number;
	width: number;
	height: number;
	worker: Worker;
	setData(data: { nodes: GraphNodes }): void;
	updateZoom(): void;
	testCSS(): void;
	setPan(x: number, y: number): void;
	setScale(n: number): void;
	changed(): void;
	getHighlightNode(): GraphNode | null;
}
interface GraphView extends ItemView {
	renderer: GraphRenderer;
	dataEngine: { render(): unknown };
}

function pixi(): Pixi | undefined {
	return (window as unknown as { PIXI?: Pixi }).PIXI;
}

function isGraphView(view: View): view is GraphView {
	const v = view as Partial<GraphView>;
	const r = v.renderer as Partial<GraphRenderer> | undefined;
	return (
		typeof v.dataEngine?.render === "function" &&
		Array.isArray(r?.nodes) &&
		typeof r.colors === "object" &&
		typeof r.worker?.postMessage === "function" &&
		([r.setData, r.updateZoom, r.testCSS, r.setPan, r.setScale, r.changed, r.getHighlightNode] as unknown[]).every(
			(f) => typeof f === "function",
		) &&
		typeof pixi()?.Text === "function"
	);
}

// The same theme colors as the badges in the sidebar (categoryColor).
const KIND_CSS: Record<GraphKind, string> = {
	gotcha: "var(--color-red)",
	decision: "var(--color-purple)",
	pattern: "var(--color-blue)",
	tool: "var(--color-green)",
	other: "#7f8ea3",
};
const KIND_LABELS: Record<GraphKind, string> = {
	gotcha: "Gotchas",
	decision: "Decisions",
	pattern: "Patterns",
	tool: "Tools",
	other: "Captures and other",
};

const LINE_ALPHA = 0.1;
const DIMMED_ALPHA = 0.08;
const LABEL_FONT = 32;
const TITLE_FONT = 24;
const TITLE_PX = 11;
const HOVER_TITLE_PX = 13;
/** Zoom at which note titles start to show, and where they are fully visible. */
const TITLES_FROM = 2.4;
const TITLES_FULL = 4;

/** Follows the open graph views and styles each one. */
export class GraphStyler {
	private attached = new Map<View, StyledGraph>();
	private failed = new WeakSet<View>();

	constructor(
		private app: App,
		private mode: () => GraphStyleMode,
	) {}

	sync(): void {
		const open = new Set<View>(this.app.workspace.getLeavesOfType("graph").map((l) => l.view));
		for (const view of this.attached.keys()) if (!open.has(view)) this.attached.delete(view);
		if (this.mode() === "off") return;
		for (const view of open) {
			if (this.attached.has(view) || this.failed.has(view) || !isGraphView(view)) continue;
			const styled = new StyledGraph(this.app, view, this.mode, (err) => {
				console.error("Vir: could not style the graph view, showing the normal one", err);
				this.failed.add(view);
				this.attached.delete(view);
			});
			this.attached.set(view, styled);
			styled.start();
		}
	}

	refresh(): void {
		this.detachAll();
		this.sync();
	}

	detachAll(): void {
		for (const styled of this.attached.values()) styled.stop();
		this.attached.clear();
	}
}

class StyledGraph {
	private r: GraphRenderer;
	private layout: GraphLayout | null = null;
	private notes = new Map<string, GraphNote>();
	private labels: { text: PixiText; x: number; top: number; size: number }[] = [];
	private legend: HTMLElement | null = null;
	private only: GraphKind | null = null;
	private groupColors = new Map<string, Rgba>();
	private fitScale = 0;
	private stopped = false;

	constructor(
		private app: App,
		private view: GraphView,
		private mode: () => GraphStyleMode,
		private onFail: (err: unknown) => void,
	) {
		this.r = view.renderer;
	}

	start(): void {
		const proto = Object.getPrototypeOf(this.r) as GraphRenderer;
		// Instance overrides shadow the prototype; stop() deletes them.
		this.r.setData = (data) => {
			this.guard(
				() => this.setData(proto, data),
				() => proto.setData.call(this.r, data),
			);
		};
		this.r.updateZoom = () => {
			proto.updateZoom.call(this.r);
			this.guard(() => this.frame());
		};
		this.r.testCSS = () => {
			proto.testCSS.call(this.r);
			this.guard(() => {
				this.drawLabels(); // their color is baked in when they are made
				this.recolor();
			});
		};
		this.guard(() => this.view.dataEngine.render());
	}

	stop(): void {
		if (this.stopped) return;
		this.stopped = true;
		const own = this.r as Partial<GraphRenderer>;
		delete own.setData;
		delete own.updateZoom;
		delete own.testCSS;
		this.clear();
		this.r.testCSS();
		this.view.dataEngine.render();
	}

	private guard(run: () => void, fallback?: () => void): void {
		if (this.stopped) return fallback?.();
		try {
			run();
		} catch (err) {
			this.onFail(err);
			try {
				this.stop();
			} catch (stopErr) {
				console.error("Vir: could not fully restore the graph view", stopErr);
			}
			fallback?.();
		}
	}

	private setData(proto: GraphRenderer, data: { nodes: GraphNodes }): void {
		const graph = prepareGraph(data.nodes, (id) => {
			const file = this.app.vault.getAbstractFileByPath(id);
			if (!(file instanceof TFile)) return null;
			return { size: file.stat.size, frontmatter: this.app.metadataCache.getFileCache(file)?.frontmatter };
		});
		if (graph.notes.length === 0 || (this.mode() === "auto" && graph.virShare < 0.5)) {
			if (this.layout) this.clear();
			proto.setData.call(this.r, data);
			return;
		}

		proto.setData.call(this.r, { nodes: graph.nodes });
		const first = this.layout === null;
		const links = Object.entries(graph.nodes).flatMap(([from, n]) =>
			Object.keys(n.links).map((to) => [from, to] as const),
		);
		this.layout = layoutGraph(graph.notes, links);
		this.notes = new Map(graph.notes.map((n) => [n.id, n]));
		this.groupColors.clear();
		for (const [id, n] of Object.entries(graph.nodes)) if (n.color) this.groupColors.set(id, n.color);

		for (const node of this.r.nodes) {
			const note = this.notes.get(node.id);
			if (!note || Object.prototype.hasOwnProperty.call(node, "getSize")) continue;
			node.getSize = note.hub
				? () => 13 + Math.min(9, Math.sqrt(node.weight))
				: () => 7 + Math.min(5, Math.sqrt(node.weight) * 0.7);
			const title = this.titleOf(node.id);
			node.getDisplayText = () => title;
			const proto = Object.getPrototypeOf(node) as GraphNode;
			node.getTextStyle = () => {
				const style = proto.getTextStyle.call(node);
				style.fontSize = TITLE_FONT;
				style.wordWrapWidth = TITLE_FONT * 11;
				return style;
			};
			node.render = () => {
				proto.render.call(node);
				if (!node.text) return;
				// A project is named by its cluster's label.
				node.text.renderable = !note.hub;
				const px = this.r.getHighlightNode() === node ? HOVER_TITLE_PX : TITLE_PX;
				node.text.scale.set((px * window.devicePixelRatio) / (TITLE_FONT * this.r.scale));
			};
			node.clearGraphics(); // drawn again next frame, with the new title
		}
		this.pin();
		this.drawLabels();
		if (first) this.fit();
		this.recolor();
		this.drawLegend();
	}

	private titleOf(id: string): string {
		const file = this.app.vault.getAbstractFileByPath(id);
		const fm = file instanceof TFile ? this.app.metadataCache.getFileCache(file)?.frontmatter : undefined;
		return graphTitle(id, extractVirMeta(fm)?.title);
	}

	/** Holds every note at its place; a dragged note returns when it is let go. */
	private pin(): void {
		for (const node of this.r.nodes) {
			if (node.fx !== null || node === this.r.dragNode) continue;
			const p = this.layout?.positions.get(node.id);
			if (!p) continue;
			// Obsidian reads 0 as "not pinned".
			node.x = node.fx = p.x || 0.01;
			node.y = node.fy = p.y || 0.01;
		}
	}

	private frame(): void {
		if (!this.layout) return;
		this.r.textAlpha = Math.min(1, Math.max(0, (this.r.scale - TITLES_FROM) / (TITLES_FULL - TITLES_FROM)));
		this.pin();
		const hanger = this.r.hanger;
		if (!hanger) return;
		// Steady size on screen, but never bigger than the zoomed-out clusters.
		const scale = Math.max(this.r.scale, this.fitScale * 0.8);
		for (const l of this.labels) {
			if (l.text.parent !== hanger) hanger.addChild(l.text);
			l.text.x = l.x;
			l.text.y = l.top - (8 * window.devicePixelRatio) / scale;
			l.text.scale.set((l.size * window.devicePixelRatio) / (LABEL_FONT * scale));
		}
	}

	private drawLabels(): void {
		this.removeLabels();
		const Text = pixi()?.Text;
		if (!Text || !this.layout) return;
		const css = getComputedStyle(this.view.containerEl);
		for (const c of this.layout.clusters) {
			const text = new Text(c.label, {
				fontSize: LABEL_FONT,
				fontWeight: "600",
				fill: this.css("var(--text-normal)").rgb,
				fontFamily: css.fontFamily,
			});
			text.resolution = 2;
			text.anchor.set(0.5, 1);
			text.eventMode = "none";
			text.zIndex = 3;
			text.alpha = c.count >= 20 ? 0.95 : 0.7;
			this.labels.push({
				text,
				x: c.x,
				top: c.y - c.radius,
				size: 11 + Math.min(6, Math.sqrt(c.count) * 0.55),
			});
		}
	}

	private removeLabels(): void {
		for (const { text } of this.labels) {
			text.parent?.removeChild(text);
			text.destroy();
		}
		this.labels = [];
	}

	private fit(): void {
		if (!this.layout) return;
		const { clusters } = this.layout;
		const left = Math.min(...clusters.map((c) => c.x - c.radius));
		const right = Math.max(...clusters.map((c) => c.x + c.radius));
		const top = Math.min(...clusters.map((c) => c.y - c.radius)) - 80;
		const bottom = Math.max(...clusters.map((c) => c.y + c.radius));
		const w = this.r.width * window.devicePixelRatio;
		const h = this.r.height * window.devicePixelRatio;
		if (w === 0 || h === 0) return;
		const scale = Math.min((w * 0.92) / (right - left), (h * 0.9) / (bottom - top));
		this.fitScale = scale;
		this.r.targetScale = scale;
		this.r.setScale(scale);
		this.r.setPan(w / 2 - ((left + right) / 2) * scale, h / 2 - ((top + bottom) / 2) * scale);
	}

	private recolor(): void {
		if (!this.layout) return;
		const colors = Object.fromEntries(
			GRAPH_KINDS.map((k) => [k, this.css(KIND_CSS[k])]),
		) as Record<GraphKind, Rgba>;
		const hub = this.css("var(--text-normal)");
		for (const node of this.r.nodes) {
			const note = this.notes.get(node.id);
			if (!note) continue;
			const base = this.groupColors.get(node.id) ?? (note.hub ? hub : colors[note.kind]);
			const dim = this.only !== null && !note.hub && note.kind !== this.only;
			node.color = dim ? { ...base, a: DIMMED_ALPHA } : base;
		}
		this.r.colors.line = { ...this.css("var(--text-muted)"), a: LINE_ALPHA };
		this.r.changed();
	}

	private css(value: string): Rgba {
		const probe = this.view.contentEl.createDiv({ cls: "vir-graph-probe" });
		probe.style.color = value;
		const parts = getComputedStyle(probe).color.match(/[\d.]+/g)?.map(Number) ?? [];
		probe.remove();
		const [red = 128, green = 128, blue = 128, a = 1] = parts;
		return { a, rgb: (Math.round(red) << 16) | (Math.round(green) << 8) | Math.round(blue) };
	}

	private drawLegend(): void {
		this.legend?.remove();
		const legend = this.view.contentEl.createDiv({
			cls: "vir-graph-legend",
			attr: { role: "group", "aria-label": "Highlight a note type" },
		});
		this.legend = legend;
		for (const kind of GRAPH_KINDS) {
			let count = 0;
			for (const n of this.notes.values()) if (!n.hub && n.kind === kind) count += 1;
			if (count === 0) continue;
			const row = legend.createEl("button", {
				cls: "vir-graph-legend-row",
				attr: { type: "button", "aria-pressed": String(this.only === kind) },
			});
			row.createSpan({ cls: "vir-graph-legend-dot" }).style.background = KIND_CSS[kind];
			row.createSpan({ text: KIND_LABELS[kind] });
			row.createSpan({ cls: "vir-graph-legend-count", text: String(count) });
			row.onclick = () => {
				this.only = this.only === kind ? null : kind;
				legend.querySelectorAll("button").forEach((b) =>
					b.setAttribute("aria-pressed", String(b === row && this.only === kind)),
				);
				this.guard(() => this.recolor());
			};
		}
		const hub = legend.createDiv({ cls: "vir-graph-legend-row is-static" });
		hub.createSpan({ cls: "vir-graph-legend-dot is-project" });
		hub.createSpan({ text: "Project" });
	}

	private clear(): void {
		this.layout = null;
		this.notes.clear();
		this.groupColors.clear();
		this.only = null;
		this.legend?.remove();
		this.legend = null;
		this.removeLabels();
		for (const node of this.r.nodes) {
			node.fx = null;
			node.fy = null;
			const own = node as Partial<GraphNode>;
			delete own.getSize;
			delete own.getDisplayText;
			delete own.getTextStyle;
			delete own.render;
			node.clearGraphics();
		}
		// Let Obsidian's own physics take the notes back.
		this.r.worker.postMessage({ alpha: 1, run: true });
	}
}
