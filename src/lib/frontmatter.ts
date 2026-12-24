import type { VirCategory } from "../types";

export const VIR_CATEGORIES: readonly VirCategory[] = [
	"pattern",
	"gotcha",
	"decision",
	"tool",
	"article",
	"topic",
	"pdf",
	"insight",
	"meeting",
	"capture",
];

// Notes that classify by `type`; their `category` is absent or a sub-taxonomy.
const TYPED: readonly unknown[] = ["topic", "article", "pdf", "insight", "meeting", "capture"];

export function isVirCategory(value: unknown): value is VirCategory {
	return typeof value === "string" && (VIR_CATEGORIES as readonly string[]).includes(value);
}

export interface VirNoteMeta {
	category: VirCategory;
	project?: string;
	date?: string;
	title?: string;
	confidence?: number;
	/** `verified: true`, stamped by `vir review` when a human approves the note. */
	verified: boolean;
}

// `vir dedupe` moves a merge loser, frontmatter intact, into a flat
// `archived/` folder under the output dir. Unlike `.rejected/`, Obsidian indexes
// it, so the Recent scan must skip it by path: the file carries no marker.
export function isArchivedPath(path: string): boolean {
	const parts = path.split("/");
	return parts.length >= 2 && parts[parts.length - 2] === "archived";
}

// Dimmed, never hidden: about a third of recent notes score below 0.7. The CLI
// sends 0 for a note without a score, so 0 is "unscored", not "worst".
export function isLowConfidence(
	meta: Pick<VirNoteMeta, "confidence" | "verified">,
	minConfidence: number,
): boolean {
	if (meta.verified) return false;
	return typeof meta.confidence === "number" && meta.confidence > 0 && meta.confidence < minConfidence;
}

/** vir names most session notes with a slug (`topic: sqlite-lock-on-wake`): show it as words. */
export function readableTitle(title: string): string {
	return /^[^\s-]+(-[^\s-]+){2,}$/.test(title) ? title.replace(/-/g, " ") : title;
}

// The note's display title. Sessions carry `topic`; topics carry `title`;
// articles/pdfs carry `source_title` (NOT a `title:` key). The wire contract
// has no title field, so both panes read this from frontmatter — the basename
// slug (`vibe-driven-…-a53874e0`) is the fallback, not the title.
export function titleFromFrontmatter(
	fm: Record<string, unknown> | null | undefined,
): string | undefined {
	if (!fm) return undefined;
	for (const key of ["source_title", "title", "topic"]) {
		const v = fm[key];
		if (typeof v === "string" && v.trim().length > 0) return readableTitle(v.trim());
	}
	return undefined;
}

/** Fallback title: the filename as words, without the trailing session id. */
export function slugTitle(path: string): string {
	const base = (path.split("/").pop() ?? path).replace(/\.md$/i, "");
	return base.replace(/-[0-9a-f]{8}$/, "").replace(/-/g, " ");
}

export function extractVirMeta(
	fm: Record<string, unknown> | null | undefined,
): VirNoteMeta | null {
	if (!fm) return null;
	// The source-typed notes (topic/article/pdf) classify by `type`, not
	// `category`: topics carry NO `category`, while articles/pdfs carry a
	// SUB-taxonomy there (concept/…, paper/…) that isn't a wire category. Mirror
	// the CLI's `categoryOf` so the Recent scan surfaces them like sessions —
	// without this, a pdf's `category: paper` fails isVirCategory and the note is
	// dropped from Recent entirely (and articles had the same latent bug).
	const type = fm["type"];
	const category = TYPED.includes(type) ? type : fm["category"];
	if (!isVirCategory(category)) return null;
	// vir query serves accepted insights only; candidates stay out here too.
	if (category === "insight" && fm["status"] !== "accepted") return null;
	const project = typeof fm["project"] === "string" ? fm["project"] : undefined;
	// Sessions have `date`; topics fall back to `updated`/`created`; articles/pdfs
	// have only `distilled_at`. Include it so dateless source notes sort by
	// recency and survive the Recent tab's date-sort-then-slice (the topic bug).
	const date =
		typeof fm["date"] === "string"
			? fm["date"]
			: typeof fm["updated"] === "string"
				? fm["updated"]
				: typeof fm["created"] === "string"
					? fm["created"]
					: typeof fm["distilled_at"] === "string"
						? fm["distilled_at"]
						: typeof fm["last_seen"] === "string"
							? fm["last_seen"]
							: undefined;
	const confidence = typeof fm["confidence"] === "number" ? fm["confidence"] : undefined;
	return {
		category,
		project,
		date,
		title: titleFromFrontmatter(fm),
		confidence,
		verified: fm["verified"] === true,
	};
}
