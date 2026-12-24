import { describe, it, expect } from "vitest";
import { layoutGraph, mergeSmallClusters, projectKey, ringSlots, SMALL_CLUSTER, type GraphNote } from "../src/lib/graph-layout";
import { prepareGraph, type FileInfo, type GraphNodes } from "../src/lib/graph-notes";

const KINDS = ["gotcha", "decision", "pattern", "tool"] as const;

function project(name: string, count: number): GraphNote[] {
	const base = { cluster: `project:${name}`, label: name };
	return [
		{ ...base, id: `projects/${name}.md`, kind: "other", hub: true },
		...Array.from({ length: count }, (_, i) => ({
			...base,
			id: `${name}-${i}`,
			kind: KINDS[i % 4],
			hub: false,
		})),
	];
}

describe("ringSlots", () => {
	it("gives every note its own spot", () => {
		const slots = ringSlots(130);
		expect(slots).toHaveLength(130);
		for (let i = 0; i < slots.length; i++) {
			for (let j = i + 1; j < slots.length; j++) {
				expect(Math.hypot(slots[i].x - slots[j].x, slots[i].y - slots[j].y)).toBeGreaterThan(35);
			}
		}
	});
});

describe("layoutGraph", () => {
	const notes = mergeSmallClusters([
		...project("big", 120),
		...project("mid", 60),
		...project("alone", 40),
		...project("island", 9),
		...project("one", 1),
		...project("two", 2),
	]);
	const links: [string, string][] = [["big-1", "mid-1"]];
	const layout = layoutGraph(notes, links);

	it("places every note and keeps clusters apart", () => {
		expect(layout.positions.size).toBe(notes.length);
		for (const a of layout.clusters) {
			for (const b of layout.clusters) {
				if (a === b) continue;
				expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeGreaterThan(a.radius + b.radius);
			}
		}
	});
	it("puts the project page in the middle of its cluster", () => {
		const big = layout.clusters.find((c) => c.label === "big");
		expect(layout.positions.get("projects/big.md")).toEqual({ x: big?.x, y: big?.y });
		expect(big?.count).toBe(120);
	});
	it("marks clusters without outside links as islands", () => {
		const islands = layout.clusters.filter((c) => c.island).map((c) => c.label);
		expect(islands.sort()).toEqual(["alone", "island", SMALL_CLUSTER]);
	});
	it("gathers projects with one or two notes", () => {
		expect(layout.clusters.some((c) => c.label === "one" || c.label === "two")).toBe(false);
		expect(layout.clusters.find((c) => c.label === SMALL_CLUSTER)?.count).toBe(3);
	});
	it("is the same every time", () => {
		expect(layoutGraph(notes, links)).toEqual(layout);
	});
	it("handles an empty graph and one of only islands", () => {
		expect(layoutGraph([], []).clusters).toEqual([]);
		expect(layoutGraph(project("solo", 5), []).clusters).toHaveLength(1);
	});
});

describe("prepareGraph", () => {
	const three = (name: string, root = "") =>
		Object.fromEntries([1, 2, 3].map((i) => [`${root}gotchas/${name}${i}.md`, session("gotcha", name)]));
	const session = (category: string, name: string): FileInfo => ({
		size: 100,
		frontmatter: { category, project: name, topic: "x" },
	});
	function run(files: Record<string, FileInfo>, links: Record<string, string[]>) {
		const nodes: GraphNodes = {};
		const add = (id: string) => (nodes[id] ??= { type: files[id] ? "" : "unresolved", links: {} });
		Object.keys(files).forEach(add);
		for (const [from, targets] of Object.entries(links)) {
			for (const to of targets) {
				add(to);
				add(from).links[to] = true;
			}
		}
		return prepareGraph(nodes, (id) => files[id] ?? null);
	}

	it("drops category hubs, whether unresolved or an empty file", () => {
		const g = run(
			{ "gotchas/a.md": session("gotcha", "vir"), "decision.md": { size: 0, frontmatter: null } },
			{ "gotchas/a.md": ["gotcha", "decision.md"] },
		);
		expect(Object.keys(g.nodes)).toEqual(["gotchas/a.md"]);
		expect(g.nodes["gotchas/a.md"].links).toEqual({});
	});
	it("keeps the user's own note that shares a hub's name", () => {
		const g = run(
			{ "vir/gotchas/a.md": session("gotcha", "vir"), "meeting.md": { size: 40, frontmatter: null } },
			{},
		);
		expect(g.nodes["meeting.md"]).toBeDefined();
	});
	it("drops vir's index, log and archived notes but not the user's", () => {
		const own = { size: 9, frontmatter: null };
		const g = run(
			{
				"vir/gotchas/a.md": session("gotcha", "vir"),
				"vir/index.md": own,
				"vir/log.md": own,
				"vir/archived/b.md": session("gotcha", "vir"),
				"index.md": own,
				"work/archived/c.md": own,
			},
			{},
		);
		expect(Object.keys(g.nodes).sort()).toEqual(["index.md", "vir/gotchas/a.md", "work/archived/c.md"]);
	});
	it("matches a project's page however the name is spelled", () => {
		expect(projectKey("my.app")).toBe("my-app");
		const g = run(
			{
				...three("shop_us"),
				"projects/shop-us.md": { size: 50, frontmatter: { project: "shop-us" } },
			},
			{ "gotchas/shop_us1.md": ["projects/shop-us.md"] },
		);
		expect(new Set(g.notes.map((n) => n.cluster)).size).toBe(1);
		expect(g.notes.find((n) => n.hub)?.id).toBe("projects/shop-us.md");
	});
	it("uses an unresolved project link as the center when there is no page yet", () => {
		const g = run(three("vir"), { "gotchas/vir1.md": ["vir", "gone-1234abcd"] });
		expect(g.notes.find((n) => n.hub)?.id).toBe("vir");
		expect(g.nodes["gone-1234abcd"]).toBeUndefined();
	});
	it("leaves out the project page of a project too small for a cluster", () => {
		const g = run({ "gotchas/a.md": session("gotcha", "tiny") }, { "gotchas/a.md": ["tiny"] });
		expect(Object.keys(g.nodes)).toEqual(["gotchas/a.md"]);
		expect(g.notes[0].cluster).toBe(SMALL_CLUSTER);
	});
	it("reports how much of the graph is vir's", () => {
		const own = { size: 9, frontmatter: null };
		const g = run(
			{ "vir/gotchas/a.md": session("gotcha", "vir"), "x.md": own, "y.md": own, "z.md": own },
			{},
		);
		expect(g.virShare).toBe(0.25);
	});
});
