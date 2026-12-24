<p align="center"><img src="docs/vir_graph_spiral.svg" width="120" height="120" alt="vir logo"></p>

# Vir for Obsidian

**An LLM Wiki for Claude Code, in your Obsidian sidebar.** Surface relevant notes from your distilled session knowledge as you work.

> [`vir`](https://www.npmjs.com/package/@djolex999/vir-cli) distills your Claude Code sessions into an Obsidian vault of patterns, gotchas, decisions, and tools. This plugin brings that knowledge into Obsidian's sidebar — so the right note finds you while you're writing, not three searches later.

<p align="center"><img src="docs/screenshot.png" width="340" alt="Vir's Search tab in the Obsidian sidebar: a search box, type and project filters, and results with titles, colored type badges and previews"></p>

## What it does

- **Status bar** — a live health dot for the vir daemon (healthy / stale / down / CLI-not-found). Click it to open settings.
- **Search**: type to filter note titles instantly, press Enter to have `vir` search inside the notes. Filter by type and project.
- **Related**: notes relevant to the one you have open.
- **Review**: approve or reject the notes `vir audit` flagged.
- **Graph**: the graph view grouped by project, colored by note type, with a legend.
- **Commands** — `Vir: Search vault`, `Vir: Surface related notes`, and `Vir: Open settings` from the command palette.

## Install

**From the Community Plugins marketplace:** open Settings → Community plugins → Browse, search for **Vir**, and click Install.

**Manual install:**

1. Download `main.js`, `manifest.json`, and `styles.css` from the [latest release](https://github.com/djolex999/vir-obsidian/releases).
2. Copy them into `<your-vault>/.obsidian/plugins/vir/`.
3. Reload Obsidian, then enable **Vir** under Settings → Community plugins.

## Setup

This plugin is a thin client over the `vir` CLI — install and configure it first:

```bash
npm install -g @djolex999/vir-cli
vir init          # interactive setup: points vir at your vault, configures the daemon
```

Then, in the plugin's settings:

1. Click **Detect** to resolve the `vir` binary path. (Detect runs through your login shell, so it finds binaries installed via **nvm**/**asdf** — Obsidian's own process PATH usually doesn't include those, which is why a bare `vir` may not work.)
2. Click **Test connection** to confirm the plugin can reach `vir doctor`.
3. Adjust poll interval, recent/related counts, and the low-confidence threshold to taste.

> **Desktop only.** `vir` is a CLI tool bound to a background daemon, so the plugin doesn't run on mobile.

## The surfaces

### Status bar
A colored dot reflects daemon health, polled on an interval (default 30s):

- 🟢 **healthy** — daemon running
- 🟡 **stale** — daemon up, last poll was a while ago (tooltip shows when)
- 🔴 **down / unreachable** — daemon not running
- ⚪ **unknown** — the `vir` CLI couldn't be found (set the path in settings)

### Search tab
Opens on your newest vir notes. Two searches share one box:

- **Typing** matches note titles and projects at once, from Obsidian's own cache. Accents don't matter (`cuvanje` finds `čuvanje`).
- **Enter** runs `vir query`, which searches note contents and takes a few seconds. Results keep `vir`'s ranking and show a short preview.

The two menus filter by type (`pattern` · `gotcha` · `decision` · `tool` · `article` · `topic` · `pdf` · `insight` · `meeting` · `capture`) and by project. Notes `vir dedupe` moved to `archived/`, and insights you haven't accepted, are left out.

The `Vir: Search vault` command opens the same search in a dialog.

Meeting notes and captures come from `vir ingest` (vir-cli 0.42.0 or newer).

### Related tab
Runs `vir query` against the note you have open and lists the most relevant ones in `vir`'s own order. It asks only while the tab is visible and remembers answers for 10 minutes.

In every list, a green ✓ marks a note approved in `vir review`. Notes below the low-confidence threshold are dimmed, not hidden, unless a human verified them. Captures, meetings and insights have no score and are never dimmed.

### Review tab

Lists the notes `vir audit` flagged, worst first, each with the auditor's verdict and reason. Open a queued note and a card appears on the Related and Review tabs with Approve and Reject buttons. Reject moves the note to `.rejected/` and shows an 8-second Undo; after it expires, restore the note with `vir review --restore <name>` in a terminal. Three commands cover the same flow and can take hotkeys: "Approve current note", "Reject current note" and "Open next note to review".

Needs vir-cli 0.23.0 or newer; on an older binary the tab shows an update message. `vir audit` itself stays in the terminal.

Edits to a note's body are replaced the next time vir rewrites it; approve records your verdict, not your edits.

### Graph view

Opening Obsidian's graph view shows each project as its own round cluster, with its name above it and its notes grouped by type:

- **Legend**: each note type with its color and count. Click a type to highlight only those notes; click again to clear.
- **Zoom in** to see note titles. **Hover** a note to light up its links.
- Projects with one or two notes share a "small projects" cluster. Projects with no links to others sit in the outer ring.
- Left out: vir's category pages, `index`, `log`, archived notes, links to notes that no longer exist, and project pages with fewer than three notes.

By default this applies when at least half of the notes in the graph come from vir. Change it under **Settings → Vir → Graph view style** (Automatic, Always, Off) or with the `Vir: Toggle graph style` command. Your own graph color groups and filters keep working, and nothing is written to your graph settings beyond the zoom level Obsidian saves itself. The local graph is unchanged.

Obsidian has no official API for the graph view, so an Obsidian update can break this. If that happens, the plugin shows the normal graph instead.

## Links

- **vir CLI** — [`@djolex999/vir-cli` on npm](https://www.npmjs.com/package/@djolex999/vir-cli)
- **Support**: [buy me a coffee on Ko-fi](https://ko-fi.com/djmarkovic) if vir helps you
- **The Compounding Codebase** — the manifesto behind vir.

## License

[MIT](LICENSE) © Djordje Marković
