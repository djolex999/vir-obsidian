import { extractVirMeta, isArchivedPath, slugTitle } from "./frontmatter";
import { MIXED_CLUSTER, mergeSmallClusters, projectKey, type GraphKind, type GraphNote } from "./graph-layout";

/** The node map Obsidian hands its graph renderer. */
export interface GraphNodeData {
	type: string;
	links: Record<string, unknown>;
	color?: { a: number; rgb: number } | null;
}
export type GraphNodes = Record<string, GraphNodeData>;

export interface FileInfo {
	size: number;
	frontmatter: Record<string, unknown> | null | undefined;
}

export interface PreparedGraph {
	nodes: GraphNodes;
	notes: GraphNote[];
	/** Share of the graph's real files that vir wrote. */
	virShare: number;
}

// Every vir note links to its category page, so these pull the whole graph into
// one ball. They are unresolved links, or the empty file a click on one creates.
const CATEGORY_HUBS = new Set([
	"pattern", "gotcha", "decision", "tool", "article", "topic",
	"pdf", "paper", "insight", "meeting", "capture",
]);

const SOURCE_LABELS: Record<string, string> = {
	capture: "captures",
	meeting: "meetings",
	article: "articles and papers",
	pdf: "articles and papers",
	topic: "topics",
	insight: "insights",
};

function baseName(id: string): string {
	return (id.split("/").pop() ?? id).replace(/\.md$/i, "");
}

function parentDir(id: string): string {
	return id.split("/").slice(0, -1).join("/");
}

function noteKind(category: string): GraphKind {
	return category === "gotcha" || category === "decision" || category === "pattern" || category === "tool"
		? category
		: "other";
}

function projectOf(fm: Record<string, unknown>): string | null {
	if (typeof fm["project"] === "string" && fm["project"].trim()) return fm["project"].trim();
	const many = fm["projects"];
	return Array.isArray(many) && typeof many[0] === "string" ? many[0] : null;
}

/** Drops vir's plumbing from the graph and says which cluster each note belongs to. */
export function prepareGraph(data: GraphNodes, fileInfo: (id: string) => FileInfo | null): PreparedGraph {
	const info = new Map(Object.keys(data).map((id) => [id, fileInfo(id)] as const));
	const notes = new Map<string, GraphNote>();
	const roots = new Set<string>();
	const projects = new Map<string, string>();

	for (const [id, file] of info) {
		const fm = file?.frontmatter;
		const meta = extractVirMeta(fm);
		if (!fm || !meta || isArchivedPath(id)) continue;
		const project = projectOf(fm);
		const key = project === null ? "" : projectKey(project);
		if (project !== null && key !== "" && !projects.has(key)) projects.set(key, project);
		const source = SOURCE_LABELS[meta.category] ?? "other notes";
		notes.set(id, {
			id,
			cluster: key !== "" ? `project:${key}` : `source:${source}`,
			label: key !== "" ? (projects.get(key) ?? key) : source,
			kind: noteKind(meta.category),
			hub: false,
		});
		// Insights sit one folder deeper than the rest, so they can't name the root.
		if (meta.category !== "insight") roots.add(parentDir(parentDir(id)));
	}
	const virNotes = notes.size;

	const linkedOnlyByVir = new Map<string, boolean>();
	for (const [from, node] of Object.entries(data)) {
		const vir = notes.has(from) || isArchivedPath(from) || roots.has(parentDir(from));
		for (const to of Object.keys(node.links)) {
			linkedOnlyByVir.set(to, (linkedOnlyByVir.get(to) ?? true) && vir);
		}
	}

	const dropped = new Set<string>();
	const hubs = new Set<string>();
	let files = 0;
	// Real files first: a project's page wins over an unresolved spelling of its name.
	const filesFirst = [...info].sort((a, b) => Number(a[1] === null) - Number(b[1] === null));
	for (const [id, file] of filesFirst) {
		const base = baseName(id);
		const parent = parentDir(id);
		if (file) files += 1;
		if (notes.has(id)) continue;
		if (CATEGORY_HUBS.has(base) && (file === null || file.size === 0)) dropped.add(id);
		else if (roots.has(parent) && (base === "index" || base === "log")) dropped.add(id);
		else if (isArchivedPath(id) && roots.has(parentDir(parent))) dropped.add(id);
		else {
			const key = projectKey(base);
			const page = /(^|\/)projects$/.test(parent) && roots.has(parentDir(parent));
			if ((page || file === null) && projects.has(key) && !hubs.has(key)) {
				hubs.add(key);
				const label = projects.get(key) ?? base;
				notes.set(id, { id, cluster: `project:${key}`, label, kind: "other", hub: true });
			} else if (file === null && data[id].type === "unresolved" && linkedOnlyByVir.get(id) === true) {
				// A Related link whose target was retitled, rejected or pruned.
				dropped.add(id);
			} else {
				const other = roots.has(parentDir(parent)) || roots.has(parent) ? MIXED_CLUSTER : "other notes";
				notes.set(id, { id, cluster: other === MIXED_CLUSTER ? other : `source:${other}`, label: other, kind: "other", hub: false });
			}
		}
	}

	const shown = mergeSmallClusters([...notes.values()]);
	const kept = new Set(shown.map((n) => n.id));
	for (const id of notes.keys()) if (!kept.has(id)) dropped.add(id);

	const nodes: GraphNodes = {};
	for (const [id, node] of Object.entries(data)) {
		if (dropped.has(id)) continue;
		nodes[id] = {
			...node,
			links: Object.fromEntries(Object.entries(node.links).filter(([to]) => !dropped.has(to))),
		};
	}
	return { nodes, notes: shown, virShare: files === 0 ? 0 : virNotes / files };
}

export function graphTitle(id: string, title: string | undefined): string {
	const text = title ?? slugTitle(id);
	return text.length > 48 ? `${text.slice(0, 47).trimEnd()}…` : text;
}
