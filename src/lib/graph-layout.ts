// Pure geometry for the graph view: each cluster is a round group of notes,
// colored types side by side, packed without overlaps. No Obsidian imports.

export type GraphKind = "gotcha" | "decision" | "pattern" | "tool" | "other";

export const GRAPH_KINDS: readonly GraphKind[] = ["gotcha", "decision", "pattern", "tool", "other"];

export interface GraphNote {
	id: string;
	/** Cluster key: a project slug, or a source group such as "captures". */
	cluster: string;
	label: string;
	kind: GraphKind;
	/** The project's own page: drawn in the middle of its cluster. */
	hub: boolean;
}

export interface Point {
	x: number;
	y: number;
}

export interface GraphCluster extends Point {
	key: string;
	label: string;
	radius: number;
	count: number;
	/** No link to any other cluster. */
	island: boolean;
}

export interface GraphLayout {
	positions: Map<string, Point>;
	clusters: GraphCluster[];
}

const NOTE_GAP = 52;
const CLUSTER_GAP = 110;
/** Room above each cluster for its name. */
const LABEL_ROOM = 60;
/** Wider than tall, like the pane it is shown in. */
const ASPECT = 1.5;
export const SMALL_CLUSTER = "small projects";
export const MIXED_CLUSTER = "journal and more";
const MIN_CLUSTER_NOTES = 3;

export function projectKey(name: string): string {
	return name
		.toLowerCase()
		.replace(/[^\p{L}\p{N}]+/gu, "-")
		.replace(/^-+|-+$/g, "");
}

/**
 * Projects with one or two notes share a cluster, and so do source types, so
 * they don't scatter as lone dots. Those projects' pages have no cluster of
 * their own to sit in, so they are left out.
 */
export function mergeSmallClusters(notes: GraphNote[]): GraphNote[] {
	const counts = new Map<string, number>();
	for (const n of notes) if (!n.hub) counts.set(n.cluster, (counts.get(n.cluster) ?? 0) + 1);
	return notes.flatMap((n) => {
		if ((counts.get(n.cluster) ?? 0) >= MIN_CLUSTER_NOTES) return [n];
		const shared = n.cluster.startsWith("project:") ? SMALL_CLUSTER : MIXED_CLUSTER;
		return n.hub ? [] : [{ ...n, cluster: shared, label: shared }];
	});
}

/** Ring slots around (0,0), returned in angle order so equal types form one arc. */
export function ringSlots(count: number): Point[] {
	const slots: { angle: number; r: number }[] = [];
	for (let ring = 1; slots.length < count; ring++) {
		const r = ring * NOTE_GAP;
		const capacity = Math.floor((2 * Math.PI * r) / NOTE_GAP);
		const here = Math.min(capacity, count - slots.length);
		for (let i = 0; i < here; i++) slots.push({ angle: ((i + 0.5) / here) * 2 * Math.PI, r });
	}
	slots.sort((a, b) => a.angle - b.angle || a.r - b.r);
	return slots.map(({ angle, r }) => ({
		x: r * Math.sin(angle),
		y: -r * Math.cos(angle),
	}));
}

interface Sized {
	key: string;
	radius: number;
}

function overlaps(p: Point, radius: number, placed: readonly (Point & Sized)[]): boolean {
	return placed.some(
		(o) =>
			Math.hypot(p.x - o.x, p.y - o.y) <
			radius + o.radius + CLUSTER_GAP + (Math.abs(p.y - o.y) > Math.abs(p.x - o.x) ? LABEL_ROOM : 0),
	);
}

/** Largest first, each as close to the middle (and to what it links to) as it fits. */
function pack(items: Sized[], weight: (a: string, b: string) => number): (Point & Sized)[] {
	const placed: (Point & Sized)[] = [];
	for (const item of items) {
		let pull: Point = { x: 0, y: 0 };
		let total = 0;
		for (const o of placed) {
			const w = weight(item.key, o.key);
			pull = { x: pull.x + o.x * w, y: pull.y + o.y * w };
			total += w;
		}
		if (total > 0) pull = { x: pull.x / total, y: pull.y / total };
		let best: Point = { x: 0, y: 0 };
		let bestCost = placed.length === 0 ? 0 : Infinity;
		for (let d = 0; bestCost === Infinity || d < 40; d++) {
			for (let a = 0; a < 48; a++) {
				const angle = (a / 48) * 2 * Math.PI;
				const p = { x: d * 60 * ASPECT * Math.cos(angle), y: d * 60 * Math.sin(angle) };
				const cost =
					Math.hypot(p.x / ASPECT, p.y) + 0.35 * Math.hypot((p.x - pull.x) / ASPECT, p.y - pull.y);
				if (cost < bestCost && !overlaps(p, item.radius, placed)) {
					best = p;
					bestCost = cost;
				}
			}
		}
		placed.push({ ...item, ...best });
	}
	return placed;
}

/** Unlinked clusters sit evenly on an ellipse just outside the linked ones. */
function ringAround(items: Sized[], core: readonly (Point & Sized)[]): (Point & Sized)[] {
	if (items.length === 0) return [];
	// Alternate big and small so the ring stays balanced.
	const half = Math.ceil(items.length / 2);
	const order = items.map((_, i) => items[i % 2 === 0 ? i / 2 : half + (i - 1) / 2]);
	const total = order.reduce((s, c) => s + c.radius + CLUSTER_GAP / 2, 0);
	for (let ry = 100; ; ry += 40) {
		const placed: (Point & Sized)[] = [];
		let arc = 0;
		let ok = true;
		for (const c of order) {
			const share = c.radius + CLUSTER_GAP / 2;
			const angle = ((arc + share / 2) / total) * 2 * Math.PI - Math.PI / 2;
			arc += share;
			const p = { x: ry * ASPECT * Math.cos(angle), y: ry * Math.sin(angle) };
			if (overlaps(p, c.radius, core) || overlaps(p, c.radius, placed)) {
				ok = false;
				break;
			}
			placed.push({ ...c, ...p });
		}
		if (ok) return placed;
	}
}

export function layoutGraph(
	notes: GraphNote[],
	links: Iterable<readonly [string, string]>,
): GraphLayout {
	const clusterOf = new Map(notes.map((n) => [n.id, n.cluster]));

	const weights = new Map<string, number>();
	const linked = new Set<string>();
	for (const [from, to] of links) {
		const a = clusterOf.get(from);
		const b = clusterOf.get(to);
		if (a === undefined || b === undefined || a === b) continue;
		linked.add(a).add(b);
		for (const k of [`${a}\n${b}`, `${b}\n${a}`]) weights.set(k, (weights.get(k) ?? 0) + 1);
	}

	const groups = new Map<string, GraphNote[]>();
	for (const n of notes) {
		const g = groups.get(n.cluster);
		if (g) g.push(n);
		else groups.set(n.cluster, [n]);
	}

	const local = new Map<string, Point>();
	const sized: Sized[] = [];
	for (const [key, group] of groups) {
		const members = group
			.filter((n) => !n.hub)
			.sort(
				(a, b) =>
					GRAPH_KINDS.indexOf(a.kind) - GRAPH_KINDS.indexOf(b.kind) || (a.id < b.id ? -1 : 1),
			);
		const slots = ringSlots(members.length);
		members.forEach((n, i) => local.set(n.id, slots[i]));
		for (const n of group) if (n.hub) local.set(n.id, { x: 0, y: 0 });
		sized.push({ key, radius: Math.max(NOTE_GAP, ...slots.map((s) => Math.hypot(s.x, s.y))) });
	}
	sized.sort((a, b) => b.radius - a.radius || (a.key < b.key ? -1 : 1));

	const core = pack(
		sized.filter((c) => linked.has(c.key)),
		(a, b) => weights.get(`${a}\n${b}`) ?? 0,
	);
	const placed = [...core, ...ringAround(sized.filter((c) => !linked.has(c.key)), core)];

	const positions = new Map<string, Point>();
	const clusters = placed.map((c): GraphCluster => {
		const group = groups.get(c.key) ?? [];
		for (const n of group) {
			const p = local.get(n.id);
			if (p) positions.set(n.id, { x: c.x + p.x, y: c.y + p.y });
		}
		return {
			key: c.key,
			label: (group.find((n) => n.hub) ?? group[0]).label,
			x: c.x,
			y: c.y,
			radius: c.radius,
			count: group.filter((n) => !n.hub).length,
			island: !linked.has(c.key),
		};
	});
	return { positions, clusters };
}
