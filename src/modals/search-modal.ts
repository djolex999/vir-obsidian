import { App, Modal } from "obsidian";
import type VirPlugin from "../main";
import { SearchPanel } from "../views/search-panel";

/** The sidebar's search, in a modal: for when the sidebar is closed. */
export class VirSearchModal extends Modal {
	private readonly panel: SearchPanel;

	constructor(app: App, plugin: VirPlugin) {
		super(app);
		this.panel = new SearchPanel(app, plugin, () => this.close());
	}

	onOpen(): void {
		this.setTitle("Vir: Search vault");
		this.panel.mount(this.contentEl.createDiv({ cls: "vir-search-modal" }));
		this.panel.focus();
	}

	onClose(): void {
		this.panel.unmount();
		this.contentEl.empty();
	}
}
