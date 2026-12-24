/** Turn the CLI's raw 200-character excerpt into one readable line. */
export function cleanPreview(raw: string, title: string): string {
	let s = raw.replace(/<!--.*?-->/g, "").trim();
	s = s.replace(/^((Project|Category):\s*\[\[[^\]]*\]\]\s*)+/, "");
	s = s
		.replace(/\[\[(?:[^\]|]*\|)?([^\]]*)\]\]/g, "$1")
		.replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
		.replace(/\*\*|`/g, "")
		.replace(/(^|\s)#{1,6}\s+/g, "$1")
		.trim();
	if (title.length > 0 && s.startsWith(title)) s = s.slice(title.length).trim();
	return s.replace(/^Summary\s+/, "");
}
