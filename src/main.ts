import { Plugin, Platform, WorkspaceLeaf, ItemView, addIcon } from "obsidian";
import { VirSettings, DEFAULT_SETTINGS, VirSettingTab } from "./settings";
import { VirClient, detectVirBinary } from "./vir-client";
import { VirStatusBar } from "./status-bar";
import { VIR_VIEW_TYPE, VirSidebarView } from "./views/sidebar-view";
import { VirSearchModal } from "./modals/search-modal";
import { openPluginSettings } from "./lib/app-setting";
import { VIR_ICON_ID, VIR_ICON_SVG } from "./icon";
import { ReviewStore } from "./review-store";
import { ReviewController } from "./review-controller";
import { GraphStyler, type GraphStyleMode } from "./graph-style";
import { isAtLeast, REVIEW_MIN_CLI } from "./lib/review-queue";

export default class VirPlugin extends Plugin {
	settings!: VirSettings;
	client!: VirClient;
	reviewStore!: ReviewStore;
	review!: ReviewController;
	cliVersion: string | null = null;
	private statusBar: VirStatusBar | null = null;
	private graph: GraphStyler | null = null;

	async onload(): Promise<void> {
		await this.loadSettings();
		addIcon(VIR_ICON_ID, VIR_ICON_SVG);

		if (Platform.isMobile) {
			this.registerMobilePlaceholder();
			return;
		}

		this.client = new VirClient(this.settings.binaryPath);
		// Getter, not a captured client: refreshClient() swaps this.client.
		this.reviewStore = new ReviewStore(() => this.client);
		this.review = new ReviewController(this.app, this.reviewStore);

		// Best-effort one-time auto-detect if the path is still the bare default.
		if (this.settings.binaryPath === "vir") {
			void detectVirBinary().then((found) => {
				if (found) {
					this.settings.binaryPath = found;
					void this.saveSettings();
					this.refreshClient();
				}
			});
		}

		this.registerView(VIR_VIEW_TYPE, (leaf) => new VirSidebarView(leaf, this));

		this.addRibbonIcon(VIR_ICON_ID, "Vir: open sidebar", () => void this.activateView());

		this.statusBar = new VirStatusBar(this);
		this.statusBar.start();

		this.addSettingTab(new VirSettingTab(this.app, this));

		const graph = new GraphStyler(this.app, () => this.settings.graphStyle);
		this.graph = graph;
		this.app.workspace.onLayoutReady(() => graph.sync());
		this.registerEvent(this.app.workspace.on("layout-change", () => graph.sync()));
		this.register(() => graph.detachAll());

		this.addCommand({
			id: "search-vault",
			name: "Search vault",
			callback: () => new VirSearchModal(this.app, this).open(),
		});
		this.addCommand({
			id: "surface-related-notes",
			name: "Surface related notes",
			callback: () => void this.surfaceRelated(),
		});
		this.addCommand({
			id: "toggle-graph-style",
			name: "Toggle graph style",
			callback: () => void this.setGraphStyle(this.settings.graphStyle === "off" ? "on" : "off"),
		});
		this.addCommand({
			id: "open-settings",
			name: "Open settings",
			callback: () => this.openSettings(),
		});
		this.addCommand({
			id: "approve-current-note",
			name: "Approve current note",
			checkCallback: (checking) => {
				const file = this.app.workspace.getActiveFile();
				if (!this.review.isReviewable(file)) return false;
				if (!checking) void this.review.approve(file);
				return true;
			},
		});
		this.addCommand({
			id: "reject-current-note",
			name: "Reject current note",
			checkCallback: (checking) => {
				const file = this.app.workspace.getActiveFile();
				if (!this.review.isReviewable(file)) return false;
				if (!checking) void this.review.reject(file);
				return true;
			},
		});
		this.addCommand({
			id: "open-next-review-note",
			name: "Open next note to review",
			callback: () => void this.review.openNext(),
		});
	}

	/** Review needs vir-cli >= 0.23.0. Uses the version the status bar last saw. */
	async ensureReviewSupport(): Promise<"supported" | "unsupported" | "unknown"> {
		if (this.cliVersion === null) {
			try {
				this.cliVersion = (await this.client.doctor()).version;
			} catch {
				return "unknown";
			}
		}
		return isAtLeast(this.cliVersion, REVIEW_MIN_CLI) ? "supported" : "unsupported";
	}

	private registerMobilePlaceholder(): void {
		this.registerView(VIR_VIEW_TYPE, (leaf) => new MobilePlaceholderView(leaf));
		this.addRibbonIcon(VIR_ICON_ID, "Vir", () => void this.activateView());
	}

	async loadSettings(): Promise<void> {
		const saved = (await this.loadData()) as Partial<VirSettings> | null;
		this.settings = Object.assign({}, DEFAULT_SETTINGS, saved);
	}

	async saveSettings(): Promise<void> {
		await this.saveData(this.settings);
	}

	refreshClient(): void {
		this.client = new VirClient(this.settings.binaryPath);
	}

	async setGraphStyle(mode: GraphStyleMode): Promise<void> {
		this.settings.graphStyle = mode;
		await this.saveSettings();
		this.graph?.refresh();
	}

	restartStatusPolling(): void {
		this.statusBar?.restart();
	}

	openSettings(): void {
		openPluginSettings(this.app, this.manifest.id);
	}

	private async activateView(): Promise<WorkspaceLeaf | null> {
		const { workspace } = this.app;
		let leaf: WorkspaceLeaf | null = workspace.getLeavesOfType(VIR_VIEW_TYPE)[0] ?? null;
		if (!leaf) {
			leaf = workspace.getRightLeaf(false);
			if (leaf) await leaf.setViewState({ type: VIR_VIEW_TYPE, active: true });
		}
		if (leaf) void workspace.revealLeaf(leaf);
		return leaf;
	}

	private async surfaceRelated(): Promise<void> {
		const leaf = await this.activateView();
		const view = leaf?.view;
		if (view instanceof VirSidebarView) view.focusRelatedAndRefresh();
	}
}

class MobilePlaceholderView extends ItemView {
	constructor(leaf: WorkspaceLeaf) {
		super(leaf);
	}
	getViewType(): string {
		return VIR_VIEW_TYPE;
	}
	getDisplayText(): string {
		return "Vir";
	}
	getIcon(): string {
		return VIR_ICON_ID;
	}
	async onOpen(): Promise<void> {
		this.contentEl.empty();
		this.contentEl.createDiv({
			cls: "vir-empty",
			text: "Vir is desktop-only — it relies on the vir CLI, which is not available on mobile.",
		});
	}
}
