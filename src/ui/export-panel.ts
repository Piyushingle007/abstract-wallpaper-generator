import { DEVICE_PRESETS } from '../presets/devices.ts';
import type { ExportFormat, ExportProgress, RecentCreation, WallpaperConfig } from '../types/wallpaper.ts';
import { computeAspectLockedDimensions } from '../utils/share.ts';
import { ICON_SVG } from './icons.ts';
import { createSliderControl, type SliderControlHandle } from './slider.ts';

export interface ExportPanelCallbacks {
  onOutputChange(next: WallpaperConfig['output'], commit: boolean): void;
  onExport(): void;
  onCancelExport(): void;
  onSaveJson(): void;
  onImportJson(file: File): void;
  onShareLink(): void;
  onSaveSnapshot(): void;
  onRestoreRecent(creation: RecentCreation): void;
  onDeleteRecent(id: string): void;
}

export class ExportPanel {
  readonly element: HTMLElement;
  private readonly callbacks: ExportPanelCallbacks;
  private currentOutput!: WallpaperConfig['output'];

  private presetGrid!: HTMLDivElement;
  private widthInput!: HTMLInputElement;
  private heightInput!: HTMLInputElement;
  private lockAspectBtn!: HTMLButtonElement;
  private pngBtn!: HTMLButtonElement;
  private jpgBtn!: HTMLButtonElement;
  private qualitySlider!: SliderControlHandle;
  private exportBtn!: HTMLButtonElement;
  private progressBox!: HTMLDivElement;
  private progressBar!: HTMLDivElement;
  private progressLabel!: HTMLSpanElement;
  private progressPct!: HTMLSpanElement;
  private recentGrid!: HTMLDivElement;
  private fileInput!: HTMLInputElement;

  constructor(callbacks: ExportPanelCallbacks) {
    this.callbacks = callbacks;
    this.element = document.createElement('div');
    this.element.className = 'export-panel';
    this.buildDOM();
  }

  private buildDOM(): void {
    // Device Presets
    const presetsTitle = document.createElement('div');
    presetsTitle.className = 'sub-label';
    presetsTitle.textContent = 'Device and display presets';

    this.presetGrid = document.createElement('div');
    this.presetGrid.className = 'device-presets-grid';
    for (const preset of DEVICE_PRESETS) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'device-preset-btn';
      btn.dataset.presetId = preset.id;
      btn.innerHTML = `<span class="device-name">${preset.name}</span><span class="device-dims num">${preset.width}×${preset.height}</span>`;
      btn.addEventListener('click', () => {
        this.callbacks.onOutputChange(
          {
            ...this.currentOutput,
            devicePresetId: preset.id,
            width: preset.width,
            height: preset.height,
          },
          true,
        );
      });
      this.presetGrid.appendChild(btn);
    }

    // Custom dimensions + aspect lock
    const dimsRow = document.createElement('div');
    dimsRow.className = 'dims-row';

    const wField = document.createElement('label');
    wField.className = 'dim-field';
    wField.innerHTML = `<span>W</span>`;
    this.widthInput = document.createElement('input');
    this.widthInput.type = 'number';
    this.widthInput.min = '100';
    this.widthInput.max = '8192';
    this.widthInput.step = '1';
    this.widthInput.ariaLabel = 'Export width in pixels';
    wField.appendChild(this.widthInput);

    this.lockAspectBtn = document.createElement('button');
    this.lockAspectBtn.type = 'button';
    this.lockAspectBtn.className = 'icon-square-btn is-active';
    this.lockAspectBtn.title = 'Lock aspect ratio';
    this.lockAspectBtn.ariaLabel = 'Lock aspect ratio';
    this.lockAspectBtn.innerHTML = ICON_SVG.link;
    this.lockAspectBtn.addEventListener('click', () => {
      this.callbacks.onOutputChange(
        {
          ...this.currentOutput,
          aspectLocked: !this.currentOutput.aspectLocked,
        },
        true,
      );
    });

    const hField = document.createElement('label');
    hField.className = 'dim-field';
    hField.innerHTML = `<span>H</span>`;
    this.heightInput = document.createElement('input');
    this.heightInput.type = 'number';
    this.heightInput.min = '100';
    this.heightInput.max = '8192';
    this.heightInput.step = '1';
    this.heightInput.ariaLabel = 'Export height in pixels';
    hField.appendChild(this.heightInput);

    const swapBtn = document.createElement('button');
    swapBtn.type = 'button';
    swapBtn.className = 'icon-square-btn';
    swapBtn.title = 'Swap width and height';
    swapBtn.ariaLabel = 'Swap width and height';
    swapBtn.innerHTML = ICON_SVG.swap;
    swapBtn.addEventListener('click', () => {
      this.callbacks.onOutputChange(
        {
          ...this.currentOutput,
          devicePresetId: 'custom',
          width: this.currentOutput.height,
          height: this.currentOutput.width,
        },
        true,
      );
    });

    this.widthInput.addEventListener('change', () => {
      const val = Number(this.widthInput.value);
      if (!Number.isFinite(val)) return;
      const nextDims = this.currentOutput.aspectLocked
        ? computeAspectLockedDimensions(
            'width',
            val,
            this.currentOutput.width,
            this.currentOutput.height,
          )
        : {
            width: Math.max(100, Math.min(8192, Math.round(val))),
            height: this.currentOutput.height,
          };
      this.callbacks.onOutputChange(
        {
          ...this.currentOutput,
          devicePresetId: 'custom',
          ...nextDims,
        },
        true,
      );
    });

    this.heightInput.addEventListener('change', () => {
      const val = Number(this.heightInput.value);
      if (!Number.isFinite(val)) return;
      const nextDims = this.currentOutput.aspectLocked
        ? computeAspectLockedDimensions(
            'height',
            val,
            this.currentOutput.width,
            this.currentOutput.height,
          )
        : {
            width: this.currentOutput.width,
            height: Math.max(100, Math.min(8192, Math.round(val))),
          };
      this.callbacks.onOutputChange(
        {
          ...this.currentOutput,
          devicePresetId: 'custom',
          ...nextDims,
        },
        true,
      );
    });

    dimsRow.append(wField, this.lockAspectBtn, hField, swapBtn);

    // Format selector
    const formatRow = document.createElement('div');
    formatRow.className = 'segmented-row';

    this.pngBtn = document.createElement('button');
    this.pngBtn.type = 'button';
    this.pngBtn.className = 'seg-btn';
    this.pngBtn.textContent = 'PNG (Lossless)';
    this.pngBtn.addEventListener('click', () => this.setFormat('png'));

    this.jpgBtn = document.createElement('button');
    this.jpgBtn.type = 'button';
    this.jpgBtn.className = 'seg-btn';
    this.jpgBtn.textContent = 'JPG';
    this.jpgBtn.addEventListener('click', () => this.setFormat('jpg'));

    formatRow.append(this.pngBtn, this.jpgBtn);

    // JPG quality slider
    this.qualitySlider = createSliderControl({
      label: 'JPG quality',
      min: 50,
      max: 100,
      step: 1,
      initial: 95,
      format: (v) => `${Math.round(v)}%`,
      onInput: (v) => {
        this.callbacks.onOutputChange({ ...this.currentOutput, jpgQuality: Math.round(v) }, false);
      },
      onChange: (v) => {
        this.callbacks.onOutputChange({ ...this.currentOutput, jpgQuality: Math.round(v) }, true);
      },
    });

    // Export CTA + Progress bar
    this.exportBtn = document.createElement('button');
    this.exportBtn.type = 'button';
    this.exportBtn.className = 'secondary-export-btn num';
    this.exportBtn.textContent = 'Export wallpaper';
    this.exportBtn.addEventListener('click', () => this.callbacks.onExport());

    this.progressBox = document.createElement('div');
    this.progressBox.className = 'export-progress-box';
    this.progressBox.hidden = true;

    const pTop = document.createElement('div');
    pTop.className = 'progress-top';
    this.progressLabel = document.createElement('span');
    this.progressPct = document.createElement('span');
    this.progressPct.className = 'control-value';
    const cancelBtn = document.createElement('button');
    cancelBtn.type = 'button';
    cancelBtn.className = 'chip-btn';
    cancelBtn.textContent = 'Cancel';
    cancelBtn.addEventListener('click', () => this.callbacks.onCancelExport());
    pTop.append(this.progressLabel, this.progressPct, cancelBtn);

    const track = document.createElement('div');
    track.className = 'progress-track';
    this.progressBar = document.createElement('div');
    this.progressBar.className = 'progress-fill';
    track.appendChild(this.progressBar);
    this.progressBox.append(pTop, track);

    // Preset JSON & Share URL Actions
    const transferRow = document.createElement('div');
    transferRow.className = 'action-grid-3';

    const saveJsonBtn = document.createElement('button');
    saveJsonBtn.type = 'button';
    saveJsonBtn.className = 'secondary-btn';
    saveJsonBtn.textContent = 'Save JSON';
    saveJsonBtn.addEventListener('click', () => this.callbacks.onSaveJson());

    const loadJsonBtn = document.createElement('button');
    loadJsonBtn.type = 'button';
    loadJsonBtn.className = 'secondary-btn';
    loadJsonBtn.textContent = 'Load JSON';
    this.fileInput = document.createElement('input');
    this.fileInput.type = 'file';
    this.fileInput.accept = '.json,application/json';
    this.fileInput.hidden = true;
    this.fileInput.addEventListener('change', () => {
      const file = this.fileInput.files?.[0];
      if (file) this.callbacks.onImportJson(file);
      this.fileInput.value = '';
    });
    loadJsonBtn.addEventListener('click', () => this.fileInput.click());

    const shareBtn = document.createElement('button');
    shareBtn.type = 'button';
    shareBtn.className = 'secondary-btn';
    shareBtn.textContent = 'Share link';
    shareBtn.addEventListener('click', () => this.callbacks.onShareLink());

    transferRow.append(saveJsonBtn, loadJsonBtn, shareBtn, this.fileInput);

    // Recent Creations
    const recentHead = document.createElement('div');
    recentHead.className = 'sub-row-header';
    recentHead.innerHTML = `<span class="sub-label">Recent creations</span>`;
    const snapBtn = document.createElement('button');
    snapBtn.type = 'button';
    snapBtn.className = 'chip-btn';
    snapBtn.textContent = '+ Save look';
    snapBtn.addEventListener('click', () => this.callbacks.onSaveSnapshot());
    recentHead.appendChild(snapBtn);

    this.recentGrid = document.createElement('div');
    this.recentGrid.className = 'recent-grid';

    this.element.append(
      presetsTitle,
      this.presetGrid,
      dimsRow,
      formatRow,
      this.qualitySlider.element,
      this.exportBtn,
      this.progressBox,
      transferRow,
      recentHead,
      this.recentGrid,
    );
  }

  private setFormat(format: ExportFormat): void {
    this.callbacks.onOutputChange({ ...this.currentOutput, format }, true);
  }

  updateOutput(output: WallpaperConfig['output']): void {
    this.currentOutput = { ...output };

    if (document.activeElement !== this.widthInput) {
      this.widthInput.value = String(output.width);
    }
    if (document.activeElement !== this.heightInput) {
      this.heightInput.value = String(output.height);
    }

    this.lockAspectBtn.classList.toggle('is-active', output.aspectLocked);
    this.lockAspectBtn.setAttribute('aria-pressed', String(output.aspectLocked));
    this.lockAspectBtn.title = output.aspectLocked
      ? 'Aspect ratio locked (click to unlock)'
      : 'Aspect ratio unlocked (click to lock)';

    this.pngBtn.classList.toggle('is-active', output.format === 'png');
    this.pngBtn.setAttribute('aria-pressed', String(output.format === 'png'));
    this.jpgBtn.classList.toggle('is-active', output.format === 'jpg');
    this.jpgBtn.setAttribute('aria-pressed', String(output.format === 'jpg'));
    this.qualitySlider.element.hidden = output.format !== 'jpg';
    this.qualitySlider.setValue(output.jpgQuality);

    this.exportBtn.textContent = `Export ${output.format.toUpperCase()} (${output.width}×${output.height})`;

    this.presetGrid.querySelectorAll<HTMLButtonElement>('.device-preset-btn').forEach((btn) => {
      const id = btn.dataset.presetId;
      const preset = DEVICE_PRESETS.find((d) => d.id === id);
      const matches =
        id === output.devicePresetId ||
        Boolean(preset && preset.width === output.width && preset.height === output.height);
      btn.classList.toggle('is-active', matches);
      btn.setAttribute('aria-pressed', String(matches));
    });
  }

  setExporting(active: boolean, progress?: ExportProgress): void {
    this.exportBtn.disabled = active;
    this.progressBox.hidden = !active;
    if (progress) {
      this.progressLabel.textContent = progress.stage;
      this.progressPct.textContent = `${Math.round(progress.percent)}%`;
      const scale = Math.max(0.04, Math.min(1, progress.percent / 100));
      this.progressBar.style.transform = `scaleX(${scale.toFixed(4)})`;
    }
  }

  updateRecentCreations(items: readonly RecentCreation[]): void {
    this.recentGrid.innerHTML = '';
    if (items.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'recent-empty';
      empty.textContent = 'Export or save a look to keep presets offline.';
      this.recentGrid.appendChild(empty);
      return;
    }

    for (const item of items) {
      const card = document.createElement('div');
      card.className = 'recent-card';

      const restoreBtn = document.createElement('button');
      restoreBtn.type = 'button';
      restoreBtn.className = 'recent-thumb-btn';
      restoreBtn.title = `Load ${item.name}`;

      if (item.thumbnailDataUrl) {
        const img = document.createElement('img');
        img.src = item.thumbnailDataUrl;
        img.alt = item.name;
        restoreBtn.appendChild(img);
      } else {
        restoreBtn.style.background = `linear-gradient(160deg, ${item.config.palette.slice(0, 3).join(', ')})`;
      }

      const meta = document.createElement('span');
      meta.className = 'recent-meta';
      meta.textContent = item.name;
      restoreBtn.appendChild(meta);

      restoreBtn.addEventListener('click', () => this.callbacks.onRestoreRecent(item));

      const delBtn = document.createElement('button');
      delBtn.type = 'button';
      delBtn.className = 'recent-remove-tile';
      delBtn.title = 'Remove';
      delBtn.ariaLabel = `Remove ${item.name}`;
      delBtn.innerHTML = ICON_SVG.close;
      delBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        this.callbacks.onDeleteRecent(item.id);
      });

      card.append(restoreBtn, delBtn);
      this.recentGrid.appendChild(card);
    }
  }
}
