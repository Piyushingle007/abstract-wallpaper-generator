import { styleRegistry } from '../generators/index.ts';
import { SCENE_PRESETS, cloneConfig, createDefaultConfig } from '../presets/scenes.ts';
import type { RecentCreation, WallpaperConfig } from '../types/wallpaper.ts';
import { exportWallpaper, triggerBlobDownload } from '../utils/exporter.ts';
import { HistoryManager } from '../utils/history.ts';
import { generateSeedCode } from '../utils/prng.ts';
import {
  buildSurpriseConfig,
  decodeConfigFromHash,
  encodeConfigToHash,
  exportConfigJson,
  parseConfigJson,
} from '../utils/share.ts';
import {
  deleteRecentCreation,
  loadDraftConfig,
  loadRecentCreations,
  saveDraftConfig,
  saveRecentCreation,
} from '../utils/storage.ts';
import { ControlsPanel } from './controls-panel.ts';
import { PreviewStage } from './preview-stage.ts';
import { showToast } from './toast.ts';

export class WallpaperAppShell {
  readonly root: HTMLElement;
  private config: WallpaperConfig;
  private readonly history: HistoryManager;
  private readonly preview: PreviewStage;
  private readonly controls: ControlsPanel;
  private exportAbortController: AbortController | null = null;
  private isExporting = false;

  constructor(mountEl: HTMLElement) {
    this.root = mountEl;
    const fromHash = decodeConfigFromHash(window.location.hash);
    const fromDraft = fromHash ? null : loadDraftConfig();
    this.config = fromHash ?? fromDraft ?? createDefaultConfig('ref-folded-ribbon');
    this.history = new HistoryManager(this.config);

    this.preview = new PreviewStage({
      onToggleLockScreen: () => {},
      onToggleMockupFrame: () => {},
    });

    this.controls = new ControlsPanel({
      onConfigPatch: (mutator, commit) => this.applyPatch(mutator, commit),
      onSelectStyle: (styleId) => this.selectStyle(styleId),
      onSelectScene: (sceneId) => this.selectScene(sceneId),
      onUndo: () => this.undo(),
      onRedo: () => this.redo(),
      onReset: () => this.resetToStyleDefault(),
      onSurprise: () => this.surpriseMe(),
      onExport: () => void this.handleExport(),
      onCancelExport: () => this.cancelExport(),
      onSaveJson: () => this.handleSaveJson(),
      onImportJson: (file) => void this.handleImportJson(file),
      onShareLink: () => void this.handleShareLink(),
      onSaveSnapshot: () => this.handleSaveSnapshot(),
      onRestoreRecent: (creation) => this.restoreRecent(creation),
      onDeleteRecent: (id) => this.deleteRecent(id),
    });

    const layout = document.createElement('div');
    layout.className = 'app-layout';
    layout.append(this.controls.element, this.preview.element);
    this.root.replaceChildren(layout);

    this.controls.exportPanel.updateRecentCreations(loadRecentCreations());
    this.syncUI('sharp');
    this.bindEvents();

    if (fromHash) {
      showToast('Loaded wallpaper preset from shared link', 'info');
    }
  }

  private bindEvents(): void {
    window.addEventListener('hashchange', () => {
      const parsed = decodeConfigFromHash(window.location.hash);
      if (parsed) {
        this.config = parsed;
        this.history.push(this.config);
        saveDraftConfig(this.config);
        this.syncUI('sharp');
        showToast('Updated from URL settings link', 'info');
      }
    });

    window.addEventListener('keydown', (e) => {
      const target = e.target as HTMLElement | null;
      const isTextInput =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable);

      // Allow Cmd/Ctrl+Z everywhere except inside text inputs
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') {
        if (isTextInput) return;
        e.preventDefault();
        if (e.shiftKey) this.redo();
        else this.undo();
        return;
      }

      if (isTextInput || e.metaKey || e.ctrlKey || e.altKey) return;

      const key = e.key.toLowerCase();
      if (key === 'r') {
        e.preventDefault();
        this.randomiseFromShortcut();
      } else if (key === 's') {
        e.preventDefault();
        void this.handleExport();
      } else if (key === 'z') {
        e.preventDefault();
        if (e.shiftKey) this.redo();
        else this.undo();
      }
    });
  }

  private applyPatch(mutator: (draft: WallpaperConfig) => void, commit: boolean): void {
    const next = cloneConfig(this.config);
    mutator(next);
    this.config = next;
    if (commit) {
      this.history.push(this.config);
      saveDraftConfig(this.config);
    }
    this.syncUI(commit ? 'sharp' : 'scrub');
  }

  private selectStyle(styleId: string): void {
    if (this.config.styleId === styleId) return;
    this.applyPatch((cfg) => {
      cfg.styleId = styleId;
    }, true);
  }

  private selectScene(sceneId: string): void {
    const scene = SCENE_PRESETS.find((s) => s.id === sceneId);
    if (!scene) return;
    const preservedOutput = { ...this.config.output };
    const preservedSeed = this.config.seedLocked ? this.config.seed : scene.config.seed;
    const next = createDefaultConfig(scene.id);
    next.output = preservedOutput;
    next.seedLocked = this.config.seedLocked;
    next.seed = preservedSeed;

    this.config = next;
    this.history.push(this.config);
    saveDraftConfig(this.config);
    this.syncUI('sharp');
    showToast(`Applied "${scene.name}" preset`, 'info');
  }

  private resetToStyleDefault(): void {
    const gen = styleRegistry.require(this.config.styleId);
    const next = createDefaultConfig(gen.defaultSceneId);
    next.output = { ...this.config.output };
    next.seedLocked = this.config.seedLocked;
    if (this.config.seedLocked) {
      next.seed = this.config.seed;
    }
    this.config = next;
    this.history.push(this.config);
    saveDraftConfig(this.config);
    this.syncUI('sharp');
    showToast(`Reset ${gen.name} defaults`, 'info');
  }

  private randomiseFromShortcut(): void {
    if (this.config.seedLocked) {
      this.surpriseMe();
      return;
    }
    this.applyPatch((cfg) => {
      cfg.seed = generateSeedCode();
    }, true);
    showToast(`New seed: #${this.config.seed}`, 'info');
  }

  private surpriseMe(): void {
    this.config = buildSurpriseConfig(this.config);
    this.history.push(this.config);
    saveDraftConfig(this.config);
    this.syncUI('sharp');
    showToast(
      this.config.seedLocked
        ? 'Remixed style & palette (seed locked)'
        : `Generated fresh look #${this.config.seed}`,
      'info',
    );
  }

  private undo(): void {
    const prev = this.history.undo();
    if (!prev) return;
    this.config = prev;
    saveDraftConfig(this.config);
    this.syncUI('sharp');
  }

  private redo(): void {
    const next = this.history.redo();
    if (!next) return;
    this.config = next;
    saveDraftConfig(this.config);
    this.syncUI('sharp');
  }

  private async handleExport(): Promise<void> {
    if (this.isExporting) return;
    this.isExporting = true;
    this.exportAbortController = new AbortController();

    this.controls.exportPanel.setExporting(true, { percent: 2, stage: 'Starting export...' });

    try {
      const result = await exportWallpaper(
        cloneConfig(this.config),
        (progress) => {
          this.controls.exportPanel.setExporting(true, progress);
        },
        this.exportAbortController.signal,
      );

      triggerBlobDownload(result.blob, result.filename);
      const updatedRecents = saveRecentCreation(this.config);
      this.controls.exportPanel.updateRecentCreations(updatedRecents);
      showToast(`Exported ${result.width}×${result.height} ${this.config.output.format.toUpperCase()}`, 'success');
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        showToast('Export cancelled', 'info');
      } else {
        showToast(err instanceof Error ? err.message : 'Export failed', 'error');
      }
    } finally {
      this.isExporting = false;
      this.exportAbortController = null;
      this.controls.exportPanel.setExporting(false);
    }
  }

  private cancelExport(): void {
    this.exportAbortController?.abort();
  }

  private handleSaveJson(): void {
    const json = exportConfigJson(this.config);
    const blob = new Blob([json], { type: 'application/json' });
    triggerBlobDownload(blob, `preset-${this.config.styleId}-${this.config.seed}.json`);
    showToast('Saved preset JSON', 'success');
  }

  private async handleImportJson(file: File): Promise<void> {
    try {
      const text = await file.text();
      const loaded = parseConfigJson(text, this.config);
      this.config = loaded;
      this.history.push(this.config);
      saveDraftConfig(this.config);
      this.syncUI('sharp');
      showToast(`Loaded preset "${file.name}"`, 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Invalid preset JSON file', 'error');
    }
  }

  private async handleShareLink(): Promise<void> {
    const hash = encodeConfigToHash(this.config);
    window.history.replaceState(null, '', hash);
    const fullUrl = window.location.href;
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(fullUrl);
        showToast('Settings link copied to clipboard', 'success');
        return;
      }
    } catch {
      // Fallback below
    }
    showToast('Settings URL updated in address bar', 'info');
  }

  private handleSaveSnapshot(): void {
    const updated = saveRecentCreation(this.config);
    this.controls.exportPanel.updateRecentCreations(updated);
    showToast('Saved to Recent Creations', 'success');
  }

  private restoreRecent(creation: RecentCreation): void {
    this.config = cloneConfig(creation.config);
    this.history.push(this.config);
    saveDraftConfig(this.config);
    this.syncUI('sharp');
    showToast(`Restored "${creation.name}"`, 'info');
  }

  private deleteRecent(id: string): void {
    const updated = deleteRecentCreation(id);
    this.controls.exportPanel.updateRecentCreations(updated);
  }

  private syncUI(renderMode: 'scrub' | 'sharp'): void {
    this.controls.update(this.config, this.history.canUndo(), this.history.canRedo());
    this.preview.scheduleRender(this.config, renderMode);
  }
}
