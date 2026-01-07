import { Notice, Plugin, SuggestModal, TFolder, App, TFile } from 'obsidian';
import { DEFAULT_SETTINGS, ShuffleNotePluginSettings, ShuffleNotePluginSettingTab } from "./settings";

type RoamMode = 'folder' | 'recent';

// 漫游模式选项
interface RoamModeOption {
	id: RoamMode;
	label: string;
}

// Remember to rename these classes and interfaces!

// 文件夹选择模态框
class FolderSuggestModal extends SuggestModal<TFolder> {
	plugin: ShuffleNotePlugin;
	onSelect: (folder: TFolder) => void;

	constructor(app: App, plugin: ShuffleNotePlugin, onSelect: (folder: TFolder) => void) {
		super(app);
		this.plugin = plugin;
		this.onSelect = onSelect;
	}

	// 获取所有文件夹（支持搜索过滤）
	getSuggestions(query: string): TFolder[] {
		const allFolders = this.app.vault.getAllLoadedFiles()
			.filter(f => f instanceof TFolder) as TFolder[];

		// 清理无效的最近文件夹记录
		const validRecentPaths = this.plugin.settings.recentFolders.filter(path =>
			allFolders.some(f => f.path === path)
		);
		// 如果有清理，更新设置
		if (validRecentPaths.length !== this.plugin.settings.recentFolders.length) {
			this.plugin.settings.recentFolders = validRecentPaths;
			this.plugin.saveSettings();
		}

		// 按最近使用顺序排序
		const recentFolders: TFolder[] = [];
		const otherFolders: TFolder[] = [];

		for (const folder of allFolders) {
			const index = validRecentPaths.indexOf(folder.path);
			if (index !== -1) {
				recentFolders[index] = folder;
			} else {
				otherFolders.push(folder);
			}
		}

		// 过滤掉 recentFolders 中 undefined 的元素（清理后可能出现）
		const sortedRecentFolders = recentFolders.filter(f => f !== undefined);

		const sortedFolders = [...sortedRecentFolders, ...otherFolders];

		if (!query) {
			return sortedFolders;
		}

		// 支持按路径搜索过滤
		const lowerQuery = query.toLowerCase();
		return sortedFolders.filter(f => f.path.toLowerCase().contains(lowerQuery));
	}

	// 渲染每个选项
	renderSuggestion(folder: TFolder, el: HTMLElement): void {
		el.setText(folder.path);
	}

	// 用户选择时触发
	onChooseSuggestion(folder: TFolder, evt: MouseEvent | KeyboardEvent): void {
		this.onSelect(folder);
	}
}

// 漫游模式选择模态框
class RoamModeSuggestModal extends SuggestModal<RoamModeOption> {
	plugin: ShuffleNotePlugin;
	onSelect: (mode: RoamMode) => void;

	constructor(app: App, plugin: ShuffleNotePlugin, onSelect: (mode: RoamMode) => void) {
		super(app);
		this.plugin = plugin;
		this.onSelect = onSelect;
	}

	getSuggestions(query: string): RoamModeOption[] {
		const options: RoamModeOption[] = [
			{ id: 'folder', label: '按文件夹漫游' },
			{ id: 'recent', label: '按最后修改时间' }
		];
		return options;
	}

	renderSuggestion(option: RoamModeOption, el: HTMLElement): void {
		el.setText(option.label);
	}

	onChooseSuggestion(option: RoamModeOption, evt: MouseEvent | KeyboardEvent): void {
		this.onSelect(option.id);
	}
}

// 最近修改文件数量选择模态框
class RecentFilesCountSuggestModal extends SuggestModal<number> {
	plugin: ShuffleNotePlugin;
	onSelect: (count: number) => void;

	constructor(app: App, plugin: ShuffleNotePlugin, onSelect: (count: number) => void) {
		super(app);
		this.plugin = plugin;
		this.onSelect = onSelect;
	}

	getSuggestions(query: string): number[] {
		return [10, 20, 30, 40, 50];
	}

	renderSuggestion(count: number, el: HTMLElement): void {
		el.setText(`最近修改的 ${count} 篇笔记`);
	}

	onChooseSuggestion(count: number, evt: MouseEvent | KeyboardEvent): void {
		this.onSelect(count);
	}
}

export default class ShuffleNotePlugin extends Plugin {
	settings: ShuffleNotePluginSettings;

	async onload() {
		await this.loadSettings();

		// This creates an icon in the left ribbon.
		this.addRibbonIcon('dices', '开始漫游！', (evt: MouseEvent) => {
			// Called when the user clicks the icon.
			this.openRandomNote();
		});

		// 手动重置漫游进度
		this.addCommand({
			id: 'reset-shuffle-progress',
			name: 'reset shuffle progress',
			callback: async () => {
				this.resetAll();
				new Notice('漫游已重置，请重新选择模式');
			}
		});

		// 显示漫游进度
		this.addCommand({
			id: 'show-shuffle-progress',
			name: 'show shuffle progress',
			callback: () => {
				if (!this.settings.roamMode) {
					new Notice('当前未选择漫游模式');
					return;
				}

				if (this.settings.roamMode === 'folder') {
					if (!this.settings.selectedFolderPath) {
						new Notice('当前未选择漫游文件夹');
						return;
					}

					const allNotes = this.app.vault.getMarkdownFiles();
					const folderNotes = this.settings.selectedFolderPath === '/'
						? allNotes
						: allNotes.filter(note =>
							note.path.startsWith(this.settings.selectedFolderPath!)
						);

					const visitedCount = this.settings.visitedPath.length;
					const totalCount = folderNotes.length;

					new Notice(`正在漫游文件夹: ${this.settings.selectedFolderPath}\n已漫游: ${visitedCount}/${totalCount} 篇笔记`);
				} else if (this.settings.roamMode === 'recent') {
					const visitedCount = this.sessionVisitedRecent.size;
					const totalCount = this.settings.recentFilesCount;

					new Notice(`正在漫游最近修改的文件\n已漫游: ${visitedCount}/${totalCount} 篇笔记`);
				}
			}
		});

		// This adds a settings tab so the user can configure various aspects of the plugin
		this.addSettingTab(new ShuffleNotePluginSettingTab(this.app, this));

	}

	// 随机打开一个笔记
	async openRandomNote() {
		// 如果没有选择漫游模式，弹出模式选择菜单
		if (!this.settings.roamMode) {
			new RoamModeSuggestModal(this.app, this, async (mode: RoamMode) => {
				this.settings.roamMode = mode;
				await this.saveSettings();
				this.openRandomNote();
			}).open();
			return;
		}

		// 按文件夹漫游
		if (this.settings.roamMode === 'folder') {
			// 如果没有选中的文件夹，弹出选择器
			if (!this.settings.selectedFolderPath) {
				new FolderSuggestModal(this.app, this, async (folder: TFolder) => {
					this.settings.selectedFolderPath = folder.path;
					this.settings.visitedPath = [];

					// 更新最近文件夹列表
					const folderPath = folder.path;
					// 移除已存在的记录
					this.settings.recentFolders = this.settings.recentFolders.filter(p => p !== folderPath);
					// 插入到最前面
					this.settings.recentFolders.unshift(folderPath);
					// 只保留最近 10 个
					if (this.settings.recentFolders.length > 10) {
						this.settings.recentFolders = this.settings.recentFolders.slice(0, 10);
					}

					await this.saveSettings();
					new Notice(`已选择文件夹: ${folder.path}`);
					this.openRandomNote();
				}).open();
				return;
			}

			// 获取所有笔记
			const allNotes = this.app.vault.getMarkdownFiles();
			// 过滤出选中文件夹下的笔记（根目录 "/" 表示所有笔记）
			const folderNotes = this.settings.selectedFolderPath === '/'
				? allNotes
				: allNotes.filter(note =>
					note.path.startsWith(this.settings.selectedFolderPath!)
				);

			if (folderNotes.length === 0) {
				new Notice('该文件夹下没有笔记！');
				this.settings.selectedFolderPath = null;
				await this.saveSettings();
				this.openRandomNote();
				return;
			}

			// 为了便于快速查找，将已访问笔记路径转换为 Set
			const visitedSet = new Set(this.settings.visitedPath);
			// 过滤出未访问的笔记（候选笔记）
			let candidateNotes = folderNotes.filter(note => !visitedSet.has(note.path));

			// 如果候选笔记为空，说明该文件夹所有笔记都已访问过
			if (candidateNotes.length === 0) {
				new Notice(`文件夹 "${this.settings.selectedFolderPath}" 下的 ${folderNotes.length} 篇笔记已漫游完毕！`);
				this.settings.selectedFolderPath = null;
				this.settings.visitedPath = [];
				this.settings.roamMode = null;
				await this.saveSettings();
				return;
			}

			// 随机产生一个索引
			const randomIndex = Math.floor(Math.random() * candidateNotes.length);
			// 在候选笔记中随机选择一个笔记
			const randomNote = candidateNotes[randomIndex];
			if (!randomNote) {
				new Notice('打开失败，尝试下一个...');
				this.openRandomNote();
				return;
			}
			// 打开随机选择的笔记
			const leaf = this.app.workspace.getLeaf(false);
			await leaf.openFile(randomNote);
			// 将已访问的笔记添加到已访问列表
			this.settings.visitedPath.push(randomNote.path);
			// 保存设置
			await this.saveSettings();
			return;
		}

		// 按最近修改文件漫游
		if (this.settings.roamMode === 'recent') {
			this.openRandomRecentNote();
		}
	}

	// 按最近修改文件漫游
	private sessionVisitedRecent: Set<string> = new Set();
	private hasSelectedRecentCount: boolean = false;

	async openRandomRecentNote() {
		// 如果是第一次进入（本会话内），选择数量
		if (!this.hasSelectedRecentCount) {
			new RecentFilesCountSuggestModal(this.app, this, async (count: number) => {
				// 检查实际笔记数量
				const allNotes = this.app.vault.getMarkdownFiles();
				const actualCount = Math.min(count, allNotes.length);

				if (allNotes.length === 0) {
					new Notice('没有找到笔记！');
					this.resetAll();
					return;
				}

				if (actualCount < count) {
					new Notice(`笔记数量不足，将漫游全部 ${allNotes.length} 篇笔记`);
				}

				this.settings.recentFilesCount = actualCount;
				this.hasSelectedRecentCount = true;
				await this.saveSettings();
				this.openRandomRecentNote();
			}).open();
			return;
		}

		// 获取所有笔记，按最后修改时间排序
		const allNotes = this.app.vault.getMarkdownFiles();
		const sortedNotes = [...allNotes].sort((a, b) => b.stat.mtime - a.stat.mtime);
		// 获取最近的 N 个笔记
		const recentNotes = sortedNotes.slice(0, this.settings.recentFilesCount);

		if (recentNotes.length === 0) {
			new Notice('没有找到笔记！');
			this.resetAll();
			return;
		}

		// 过滤出未访问的笔记
		const candidateNotes = recentNotes.filter(note =>
			!this.sessionVisitedRecent.has(note.path)
		);

		// 如果候选笔记为空，说明所有笔记都已访问过
		if (candidateNotes.length === 0) {
			new Notice(`最近 ${recentNotes.length} 篇笔记已漫游完毕！`);
			this.resetAll();
			return;
		}

		// 随机产生一个索引
		const randomIndex = Math.floor(Math.random() * candidateNotes.length);
		// 在候选笔记中随机选择一个笔记
		const randomNote = candidateNotes[randomIndex];
		if (!randomNote) {
			new Notice('打开失败，尝试下一个...');
			this.openRandomRecentNote();
			return;
		}
		// 打开随机选择的笔记
		const leaf = this.app.workspace.getLeaf(false);
		await leaf.openFile(randomNote);
		// 将已访问的笔记添加到会话访问列表
		this.sessionVisitedRecent.add(randomNote.path);
	}

	// 重置所有漫游状态
	async resetAll() {
		this.settings.roamMode = null;
		this.settings.selectedFolderPath = null;
		this.settings.visitedPath = [];
		this.sessionVisitedRecent.clear();
		this.hasSelectedRecentCount = false;
		await this.saveSettings();
	}

	onunload() {
	}

	async loadSettings() {
		this.settings = Object.assign({}, DEFAULT_SETTINGS, await this.loadData() as Partial<ShuffleNotePluginSettings>);
	}

	async saveSettings() {
		await this.saveData(this.settings);
	}
}
