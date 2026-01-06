import { App, PluginSettingTab, Setting } from "obsidian";
import ShuffleNotePlugin from "./main";

export interface ShuffleNotePluginSettings {
	mySetting: string;
	visitedPath: string[];
	selectedFolderPath: string | null;
	recentFolders: string[];
	roamMode: 'folder' | 'recent' | null;
	recentFilesCount: number;
}

export const DEFAULT_SETTINGS: ShuffleNotePluginSettings = {
	mySetting: 'default',
	visitedPath: [],
	selectedFolderPath: null,
	recentFolders: [],
	roamMode: null,
	recentFilesCount: 5
}

export class ShuffleNotePluginSettingTab extends PluginSettingTab {
	plugin: ShuffleNotePlugin;

	constructor(app: App, plugin: ShuffleNotePlugin) {
		super(app, plugin);
		this.plugin = plugin;
	}

	display(): void {
		const { containerEl } = this;

		containerEl.empty();

		new Setting(containerEl)
			.setName('Settings #1')
			.setDesc('It\'s a secret')
			.addText(text => text
				.setPlaceholder('Enter your secret')
				.setValue(this.plugin.settings.mySetting)
				.onChange(async (value) => {
					this.plugin.settings.mySetting = value;
					await this.plugin.saveSettings();
				}));
	}
}
