import { styleRegistry } from '../generators/index.ts';
import { SCENE_PRESETS } from '../presets/scenes.ts';
import type {
  CapsuleFillMode,
  ExportProgress,
  RecentCreation,
  StackDirection,
  WallpaperConfig,
} from '../types/wallpaper.ts';
import { generateSeedCode } from '../utils/prng.ts';
import { createSwatchColorPicker, type SwatchPickerHandle } from './color-swatch.ts';
import { ExportPanel } from './export-panel.ts';
import { ICON_SVG } from './icons.ts';
import { PaletteEditor } from './palette-editor.ts';
import { createSliderControl, type SliderControlHandle } from './slider.ts';

export type SheetSnap = 'peek' | 'half' | 'full';

export interface ControlsPanelCallbacks {
  onConfigPatch(mutator: (draft: WallpaperConfig) => void, commit: boolean): void;
  onSelectStyle(styleId: string): void;
  onSelectScene(sceneId: string): void;
  onUndo(): void;
  onRedo(): void;
  onReset(): void;
  onSurprise(): void;
  onExport(): void;
  onCancelExport(): void;
  onSaveJson(): void;
  onImportJson(file: File): void;
  onShareLink(): void;
  onSaveSnapshot(): void;
  onRestoreRecent(creation: RecentCreation): void;
  onDeleteRecent(id: string): void;
}

interface SliderBinding {
  handle: SliderControlHandle;
  read: (cfg: WallpaperConfig) => number;
}

export class ControlsPanel {
  readonly element: HTMLElement;
  readonly exportPanel: ExportPanel;
  private readonly paletteEditor: PaletteEditor;
  private readonly callbacks: ControlsPanelCallbacks;

  private sheetSnap: SheetSnap = 'half';
  private scrollBody!: HTMLDivElement;
  private undoBtn!: HTMLButtonElement;
  private redoBtn!: HTMLButtonElement;
  private seedInput!: HTMLInputElement;
  private seedRandomBtn!: HTMLButtonElement;
  private seedLockBtn!: HTMLButtonElement;
  private styleCardsWrap!: HTMLDivElement;
  private sceneCardsWrap!: HTMLDivElement;
  private ribbonSection!: HTMLDetailsElement;
  private capsuleSection!: HTMLDetailsElement;
  private capDirBtns = new Map<StackDirection, HTMLButtonElement>();
  private capFillBtns = new Map<CapsuleFillMode, HTMLButtonElement>();
  private capOrderFrontBtn!: HTMLButtonElement;
  private capOrderBackBtn!: HTMLButtonElement;
  private bgSolidBtn!: HTMLButtonElement;
  private bgGradBtn!: HTMLButtonElement;
  private bgRadialBtn!: HTMLButtonElement;
  private bgPrimaryPicker!: SwatchPickerHandle;
  private bgSecondaryRow!: HTMLDivElement;
  private bgSecondaryPicker!: SwatchPickerHandle;
  private bgAngleRow!: HTMLDivElement;
  private stickyExportBtn!: HTMLButtonElement;
  private sheetStatusStyle!: HTMLSpanElement;
  private sheetStatusSeed!: HTMLSpanElement;

  private sliders: SliderBinding[] = [];
  private latestConfig!: WallpaperConfig;

  constructor(callbacks: ControlsPanelCallbacks) {
    this.callbacks = callbacks;
    this.element = document.createElement('aside');
    this.element.className = 'controls-panel';
    this.element.dataset.snap = this.sheetSnap;

    this.paletteEditor = new PaletteEditor({
      onPaletteChange: (palette, commit, suggestedBg) => {
        this.callbacks.onConfigPatch((cfg) => {
          cfg.palette = palette;
          if (suggestedBg) {
            cfg.background = { ...suggestedBg };
          }
        }, commit);
      },
    });

    this.exportPanel = new ExportPanel({
      onOutputChange: (output, commit) => {
        this.callbacks.onConfigPatch((cfg) => {
          cfg.output = output;
        }, commit);
      },
      onExport: callbacks.onExport,
      onCancelExport: callbacks.onCancelExport,
      onSaveJson: callbacks.onSaveJson,
      onImportJson: callbacks.onImportJson,
      onShareLink: callbacks.onShareLink,
      onSaveSnapshot: callbacks.onSaveSnapshot,
      onRestoreRecent: callbacks.onRestoreRecent,
      onDeleteRecent: callbacks.onDeleteRecent,
    });

    this.buildDOM();
  }

  private buildDOM(): void {
    // Mobile bottom-sheet drag handle bar
    const sheetHandleBar = document.createElement('div');
    sheetHandleBar.className = 'sheet-handle-bar';
    const grip = document.createElement('div');
    grip.className = 'sheet-grip';
    const sheetTopRow = document.createElement('div');
    sheetTopRow.className = 'sheet-peek-row';

    const metaGroup = document.createElement('div');
    metaGroup.className = 'sheet-peek-meta';
    this.sheetStatusStyle = document.createElement('span');
    this.sheetStatusStyle.className = 'sheet-peek-title';
    this.sheetStatusStyle.textContent = 'Folded Ribbon';
    this.sheetStatusSeed = document.createElement('span');
    this.sheetStatusSeed.className = 'sheet-peek-seed num';
    this.sheetStatusSeed.textContent = '#482910';
    metaGroup.append(this.sheetStatusStyle, this.sheetStatusSeed);

    const snapBtn = document.createElement('button');
    snapBtn.type = 'button';
    snapBtn.className = 'chip-btn';
    snapBtn.textContent = 'Resize sheet';
    snapBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      this.cycleSnap();
    });
    sheetTopRow.append(metaGroup, snapBtn);
    sheetHandleBar.append(grip, sheetTopRow);
    this.attachSheetDrag(sheetHandleBar);

    // Panel Header: Brand + Undo/Redo/Reset/Surprise
    const header = document.createElement('div');
    header.className = 'panel-header';

    const titleRow = document.createElement('div');
    titleRow.className = 'brand-row';
    titleRow.innerHTML = `
      <div class="brand-title-group">
        <h1 class="brand-name">ChromaFold</h1>
        <span class="brand-sub">Wallpaper studio</span>
      </div>
    `;
    const headerSnapBtn = document.createElement('button');
    headerSnapBtn.type = 'button';
    headerSnapBtn.className = 'chip-btn sheet-header-snap';
    headerSnapBtn.textContent = 'Resize sheet';
    headerSnapBtn.addEventListener('click', () => this.cycleSnap());
    titleRow.appendChild(headerSnapBtn);

    const headerActions = document.createElement('div');
    headerActions.className = 'header-actions';

    this.undoBtn = document.createElement('button');
    this.undoBtn.type = 'button';
    this.undoBtn.className = 'icon-btn';
    this.undoBtn.title = 'Undo (Z)';
    this.undoBtn.ariaLabel = 'Undo';
    this.undoBtn.innerHTML = ICON_SVG.undo;
    this.undoBtn.addEventListener('click', () => this.callbacks.onUndo());

    this.redoBtn = document.createElement('button');
    this.redoBtn.type = 'button';
    this.redoBtn.className = 'icon-btn';
    this.redoBtn.title = 'Redo (Shift+Z)';
    this.redoBtn.ariaLabel = 'Redo';
    this.redoBtn.innerHTML = ICON_SVG.redo;
    this.redoBtn.addEventListener('click', () => this.callbacks.onRedo());

    const resetBtn = document.createElement('button');
    resetBtn.type = 'button';
    resetBtn.className = 'chip-btn';
    resetBtn.title = 'Reset style defaults';
    resetBtn.textContent = 'Reset';
    resetBtn.addEventListener('click', () => this.callbacks.onReset());

    const surpriseBtn = document.createElement('button');
    surpriseBtn.type = 'button';
    surpriseBtn.className = 'chip-btn is-highlighted';
    surpriseBtn.textContent = 'Surprise me';
    surpriseBtn.addEventListener('click', () => this.callbacks.onSurprise());

    headerActions.append(this.undoBtn, this.redoBtn, resetBtn, surpriseBtn);
    header.append(titleRow, headerActions);

    this.scrollBody = document.createElement('div');
    this.scrollBody.className = 'panel-scroll';

    // 1. Style, Reference Scenes & Seed
    const styleSec = this.createSection('Style and seed', true);
    this.styleCardsWrap = document.createElement('div');
    this.styleCardsWrap.className = 'style-list';
    for (const gen of styleRegistry.list()) {
      const card = document.createElement('button');
      card.type = 'button';
      card.className = 'style-card';
      card.dataset.styleId = gen.id;
      card.innerHTML = `<span class="style-card-title">${gen.name}</span><span class="style-card-desc">${gen.tagline}</span>`;
      card.addEventListener('click', () => this.callbacks.onSelectStyle(gen.id));
      this.styleCardsWrap.appendChild(card);
    }

    const scenesTitle = document.createElement('div');
    scenesTitle.className = 'sub-label';
    scenesTitle.textContent = 'Reference and curated presets';
    this.sceneCardsWrap = document.createElement('div');
    this.sceneCardsWrap.className = 'scene-pills-grid';
    for (const scene of SCENE_PRESETS) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'scene-pill';
      btn.dataset.sceneId = scene.id;
      const badgeHtml = scene.badge ? `<span class="scene-badge">${scene.badge}</span>` : '';
      btn.innerHTML = `
        <div class="scene-pill-top">
          <span class="scene-name">${scene.name}</span>
          ${badgeHtml}
        </div>
        <span class="scene-sub">${scene.subtitle}</span>
      `;
      btn.addEventListener('click', () => this.callbacks.onSelectScene(scene.id));
      this.sceneCardsWrap.appendChild(btn);
    }

    const seedRow = document.createElement('div');
    seedRow.className = 'seed-row';
    const seedLabel = document.createElement('label');
    seedLabel.className = 'seed-field';
    seedLabel.innerHTML = `<span>Seed</span>`;
    this.seedInput = document.createElement('input');
    this.seedInput.type = 'text';
    this.seedInput.className = 'num';
    this.seedInput.maxLength = 24;
    this.seedInput.spellcheck = false;
    this.seedInput.ariaLabel = 'Seed value';
    this.seedInput.addEventListener('change', () => {
      const next = this.seedInput.value.trim() || '1';
      this.callbacks.onConfigPatch((cfg) => {
        cfg.seed = next;
      }, true);
    });
    seedLabel.appendChild(this.seedInput);

    this.seedRandomBtn = document.createElement('button');
    this.seedRandomBtn.type = 'button';
    this.seedRandomBtn.className = 'chip-btn';
    this.seedRandomBtn.title = 'Randomise seed (R)';
    this.seedRandomBtn.textContent = 'Randomise';
    this.seedRandomBtn.addEventListener('click', () => {
      if (this.latestConfig.seedLocked) return;
      this.callbacks.onConfigPatch((cfg) => {
        cfg.seed = generateSeedCode();
      }, true);
    });

    this.seedLockBtn = document.createElement('button');
    this.seedLockBtn.type = 'button';
    this.seedLockBtn.className = 'chip-btn';
    this.seedLockBtn.textContent = 'Lock';
    this.seedLockBtn.addEventListener('click', () => {
      this.callbacks.onConfigPatch((cfg) => {
        cfg.seedLocked = !cfg.seedLocked;
      }, true);
    });

    seedRow.append(seedLabel, this.seedRandomBtn, this.seedLockBtn);
    styleSec.body.append(this.styleCardsWrap, scenesTitle, this.sceneCardsWrap, seedRow);

    // 2. Palette
    const paletteSec = this.createSection('Palette', true);
    paletteSec.body.appendChild(this.paletteEditor.element);

    // 3. Geometry & Composition
    const geomSec = this.createSection('Geometry and composition', true);
    geomSec.body.append(
      this.createSlider('Layers', 2, 18, 1, (v) => String(Math.round(v)), (c) => c.layerCount, (c, v) => {
        c.layerCount = Math.round(v);
      }),
      this.createSlider('Wave amplitude', 0, 100, 1, (v) => `${Math.round(v)}%`, (c) => c.waveAmplitude, (c, v) => {
        c.waveAmplitude = v;
      }),
      this.createSlider('Frequency', 0.2, 5.0, 0.05, (v) => `${v.toFixed(2)}×`, (c) => c.frequency, (c, v) => {
        c.frequency = v;
      }),
      this.createSlider('Smoothness', 0, 100, 1, (v) => `${Math.round(v)}%`, (c) => c.smoothness, (c, v) => {
        c.smoothness = v;
      }),
      this.createSlider('Band thickness', 0.2, 2.5, 0.05, (v) => `${v.toFixed(2)}×`, (c) => c.bandThickness, (c, v) => {
        c.bandThickness = v;
      }),
      this.createSlider('Horizon position', 0.04, 0.92, 0.01, (v) => `${Math.round(v * 100)}%`, (c) => c.horizonPosition, (c, v) => {
        c.horizonPosition = v;
      }),
      this.createSlider(
        'Rotation',
        -180,
        180,
        1,
        (v) => `${Math.round(v)}°`,
        (c) => c.rotation,
        (c, v) => {
          c.rotation = v;
        },
        0,
      ),
      this.createSlider(
        'Horizontal offset',
        -40,
        40,
        1,
        (v) => `${v > 0 ? `+${Math.round(v)}` : Math.round(v)}%`,
        (c) => c.offsetX,
        (c, v) => {
          c.offsetX = v;
        },
        0,
      ),
      this.createSlider(
        'Vertical offset',
        -40,
        40,
        1,
        (v) => `${v > 0 ? `+${Math.round(v)}` : Math.round(v)}%`,
        (c) => c.offsetY,
        (c, v) => {
          c.offsetY = v;
        },
        0,
      ),
    );

    // 4. Background
    const bgSec = this.createSection('Background', false);
    const bgModeRow = document.createElement('div');
    bgModeRow.className = 'segmented-row cols-3';

    this.bgSolidBtn = document.createElement('button');
    this.bgSolidBtn.type = 'button';
    this.bgSolidBtn.className = 'seg-btn';
    this.bgSolidBtn.textContent = 'Solid';
    this.bgSolidBtn.addEventListener('click', () => {
      this.callbacks.onConfigPatch((cfg) => {
        cfg.background.mode = 'solid';
      }, true);
    });

    this.bgGradBtn = document.createElement('button');
    this.bgGradBtn.type = 'button';
    this.bgGradBtn.className = 'seg-btn';
    this.bgGradBtn.textContent = 'Linear';
    this.bgGradBtn.addEventListener('click', () => {
      this.callbacks.onConfigPatch((cfg) => {
        cfg.background.mode = 'gradient';
      }, true);
    });

    this.bgRadialBtn = document.createElement('button');
    this.bgRadialBtn.type = 'button';
    this.bgRadialBtn.className = 'seg-btn';
    this.bgRadialBtn.textContent = 'Radial';
    this.bgRadialBtn.addEventListener('click', () => {
      this.callbacks.onConfigPatch((cfg) => {
        cfg.background.mode = 'radial';
      }, true);
    });

    bgModeRow.append(this.bgSolidBtn, this.bgGradBtn, this.bgRadialBtn);

    const bgPrimaryPair = this.createColorRow('Primary colour', (hex, commit) => {
      this.callbacks.onConfigPatch((cfg) => {
        cfg.background.primary = hex;
      }, commit);
    });
    this.bgPrimaryPicker = bgPrimaryPair.picker;

    const bgSecondaryPair = this.createColorRow('Secondary colour', (hex, commit) => {
      this.callbacks.onConfigPatch((cfg) => {
        cfg.background.secondary = hex;
      }, commit);
    });
    this.bgSecondaryRow = bgSecondaryPair.row;
    this.bgSecondaryPicker = bgSecondaryPair.picker;

    const angleWrap = document.createElement('div');
    angleWrap.appendChild(
      this.createSlider('Gradient angle', 0, 360, 1, (v) => `${Math.round(v)}°`, (c) => c.background.angle, (c, v) => {
        c.background.angle = v;
      }),
    );
    this.bgAngleRow = angleWrap;

    bgSec.body.append(bgModeRow, bgPrimaryPair.row, this.bgSecondaryRow, this.bgAngleRow);

    // 5. Ribbon Shading (style-specific)
    const ribbonSec = this.createSection('Ribbon folding and shading', true);
    this.ribbonSection = ribbonSec.details;
    ribbonSec.body.append(
      this.createSlider('Fold depth', 0, 100, 1, (v) => `${Math.round(v)}%`, (c) => c.ribbon.foldDepth, (c, v) => {
        c.ribbon.foldDepth = v;
      }),
      this.createSlider('Shadow strength', 0, 100, 1, (v) => `${Math.round(v)}%`, (c) => c.ribbon.shadowStrength, (c, v) => {
        c.ribbon.shadowStrength = v;
      }),
      this.createSlider('Edge highlight width', 0, 6, 0.1, (v) => `${v.toFixed(1)} px`, (c) => c.ribbon.edgeHighlightWidth, (c, v) => {
        c.ribbon.edgeHighlightWidth = v;
      }),
      this.createSlider('Edge highlight intensity', 0, 100, 1, (v) => `${Math.round(v)}%`, (c) => c.ribbon.edgeHighlightIntensity, (c, v) => {
        c.ribbon.edgeHighlightIntensity = v;
      }),
      this.createSlider('Curl size', 0, 100, 1, (v) => `${Math.round(v)}%`, (c) => c.ribbon.curlSize, (c, v) => {
        c.ribbon.curlSize = v;
      }),
    );

    // 6. Stacked Capsules Controls (style-specific)
    const capsuleSec = this.createSection('Capsule stack and shading', true);
    this.capsuleSection = capsuleSec.details;

    const dirLabel = document.createElement('div');
    dirLabel.className = 'sub-label';
    dirLabel.textContent = 'Stack layout';

    const dirRow = document.createElement('div');
    dirRow.className = 'segmented-row cols-4';
    const dirs: Array<{ id: StackDirection; label: string }> = [
      { id: 'horizontal', label: 'Row' },
      { id: 'vertical', label: 'Column' },
      { id: 'diagonal', label: 'Step' },
      { id: 'fan', label: 'Fan' },
    ];
    for (const d of dirs) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'seg-btn';
      btn.textContent = d.label;
      btn.addEventListener('click', () => {
        this.callbacks.onConfigPatch((cfg) => {
          cfg.capsule.direction = d.id;
        }, true);
      });
      this.capDirBtns.set(d.id, btn);
      dirRow.appendChild(btn);
    }

    const fillLabel = document.createElement('div');
    fillLabel.className = 'sub-label';
    fillLabel.textContent = 'Surface finish';

    const fillRow = document.createElement('div');
    fillRow.className = 'segmented-row cols-3';
    const fills: Array<{ id: CapsuleFillMode; label: string }> = [
      { id: 'solid', label: 'Flat' },
      { id: 'sheen', label: 'Sheen' },
      { id: 'outline', label: 'Outline' },
    ];
    for (const f of fills) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'seg-btn';
      btn.textContent = f.label;
      btn.addEventListener('click', () => {
        this.callbacks.onConfigPatch((cfg) => {
          cfg.capsule.fillMode = f.id;
        }, true);
      });
      this.capFillBtns.set(f.id, btn);
      fillRow.appendChild(btn);
    }

    const orderLabel = document.createElement('div');
    orderLabel.className = 'sub-label';
    orderLabel.textContent = 'Layer order';

    const orderRow = document.createElement('div');
    orderRow.className = 'segmented-row';
    this.capOrderFrontBtn = document.createElement('button');
    this.capOrderFrontBtn.type = 'button';
    this.capOrderFrontBtn.className = 'seg-btn';
    this.capOrderFrontBtn.textContent = 'Front first';
    this.capOrderFrontBtn.addEventListener('click', () => {
      this.callbacks.onConfigPatch((cfg) => {
        cfg.capsule.reverseOrder = false;
      }, true);
    });

    this.capOrderBackBtn = document.createElement('button');
    this.capOrderBackBtn.type = 'button';
    this.capOrderBackBtn.className = 'seg-btn';
    this.capOrderBackBtn.textContent = 'Back first';
    this.capOrderBackBtn.addEventListener('click', () => {
      this.callbacks.onConfigPatch((cfg) => {
        cfg.capsule.reverseOrder = true;
      }, true);
    });
    orderRow.append(this.capOrderFrontBtn, this.capOrderBackBtn);

    capsuleSec.body.append(
      dirLabel,
      dirRow,
      this.createSlider('Capsule overlap', -30, 80, 1, (v) => `${Math.round(v)}%`, (c) => c.capsule.overlap, (c, v) => {
        c.capsule.overlap = v;
      }),
      this.createSlider('Corner roundness', 0, 100, 1, (v) => `${Math.round(v)}%`, (c) => c.capsule.cornerRadius, (c, v) => {
        c.capsule.cornerRadius = v;
      }),
      this.createSlider('Stack scale', 30, 130, 1, (v) => `${Math.round(v)}%`, (c) => c.capsule.scale, (c, v) => {
        c.capsule.scale = v;
      }),
      this.createSlider('Shadow depth', 0, 100, 1, (v) => `${Math.round(v)}%`, (c) => c.capsule.shadowStrength, (c, v) => {
        c.capsule.shadowStrength = v;
      }),
      fillLabel,
      fillRow,
      orderLabel,
      orderRow,
    );

    // 7. Finishing
    const finSec = this.createSection('Finishing and grade', false);
    finSec.body.append(
      this.createSlider('Film grain', 0, 100, 1, (v) => `${Math.round(v)}%`, (c) => c.finishing.grain, (c, v) => {
        c.finishing.grain = v;
      }),
      this.createSlider('Vignette', 0, 100, 1, (v) => `${Math.round(v)}%`, (c) => c.finishing.vignette, (c, v) => {
        c.finishing.vignette = v;
      }),
      this.createSlider('Soft blur', 0, 20, 0.5, (v) => `${v.toFixed(1)} px`, (c) => c.finishing.softBlur, (c, v) => {
        c.finishing.softBlur = v;
      }),
      this.createSlider('Brightness', -50, 50, 1, (v) => (v > 0 ? `+${Math.round(v)}` : String(Math.round(v))), (c) => c.finishing.brightness, (c, v) => {
        c.finishing.brightness = v;
      }, 0),
      this.createSlider('Contrast', 50, 150, 1, (v) => `${Math.round(v)}%`, (c) => c.finishing.contrast, (c, v) => {
        c.finishing.contrast = v;
      }, 100),
      this.createSlider('Saturation', 0, 200, 1, (v) => `${Math.round(v)}%`, (c) => c.finishing.saturation, (c, v) => {
        c.finishing.saturation = v;
      }, 100),
    );

    // 8. Output & Export
    const outSec = this.createSection('Output, export and presets', true);
    outSec.body.appendChild(this.exportPanel.element);

    this.scrollBody.append(
      styleSec.details,
      paletteSec.details,
      geomSec.details,
      bgSec.details,
      ribbonSec.details,
      capsuleSec.details,
      finSec.details,
      outSec.details,
    );

    const footer = document.createElement('div');
    footer.className = 'panel-footer';
    this.stickyExportBtn = document.createElement('button');
    this.stickyExportBtn.type = 'button';
    this.stickyExportBtn.className = 'primary-export-btn num';
    this.stickyExportBtn.textContent = 'Export PNG';
    this.stickyExportBtn.addEventListener('click', () => this.callbacks.onExport());

    const hints = document.createElement('div');
    hints.className = 'shortcut-hints';
    hints.innerHTML = `
      <span class="hint-item"><kbd>R</kbd> Randomise</span>
      <span class="hint-item"><kbd>S</kbd> Export</span>
      <span class="hint-item"><kbd>Z</kbd> Undo</span>
    `;
    footer.append(this.stickyExportBtn, hints);

    this.element.append(sheetHandleBar, header, this.scrollBody, footer);
  }

  private createSection(title: string, defaultOpen: boolean): {
    details: HTMLDetailsElement;
    body: HTMLDivElement;
  } {
    const details = document.createElement('details');
    details.className = 'accordion-section';
    details.open = defaultOpen;

    const summary = document.createElement('summary');
    summary.className = 'accordion-summary';
    summary.innerHTML = `<span>${title}</span><span class="accordion-chevron" aria-hidden="true">${ICON_SVG.chevron}</span>`;

    const body = document.createElement('div');
    body.className = 'accordion-body';
    details.append(summary, body);
    return { details, body };
  }

  private createSlider(
    label: string,
    min: number,
    max: number,
    step: number,
    format: (v: number) => string,
    read: (cfg: WallpaperConfig) => number,
    write: (cfg: WallpaperConfig, v: number) => void,
    defaultResetVal?: number,
  ): HTMLDivElement {
    const handle = createSliderControl({
      label,
      min,
      max,
      step,
      format,
      defaultResetValue: defaultResetVal,
      onInput: (val) => {
        this.callbacks.onConfigPatch((cfg) => write(cfg, val), false);
      },
      onChange: (val) => {
        this.callbacks.onConfigPatch((cfg) => write(cfg, val), true);
      },
    });
    this.sliders.push({ handle, read });
    return handle.element;
  }

  private createColorRow(
    label: string,
    onChange: (hex: string, commit: boolean) => void,
  ): {
    row: HTMLDivElement;
    picker: SwatchPickerHandle;
  } {
    const row = document.createElement('div');
    row.className = 'color-field-row';

    const lbl = document.createElement('span');
    lbl.className = 'control-label';
    lbl.textContent = label;

    const picker = createSwatchColorPicker({
      initialHex: '#000000',
      label,
      onInput: (hex) => onChange(hex, false),
      onChange: (hex) => onChange(hex, true),
    });

    row.append(lbl, picker.element);
    return { row, picker };
  }

  private cycleSnap(): void {
    const order: SheetSnap[] = ['peek', 'half', 'full'];
    const idx = order.indexOf(this.sheetSnap);
    this.setSnap(order[(idx + 1) % order.length]);
  }

  setSnap(snap: SheetSnap): void {
    this.sheetSnap = snap;
    this.element.dataset.snap = snap;
  }

  private attachSheetDrag(handle: HTMLElement): void {
    let startY = 0;
    let moved = false;
    let activeDrag = false;

    handle.addEventListener('pointerdown', (e) => {
      if ((e.target as HTMLElement).closest('button')) return;
      activeDrag = true;
      startY = e.clientY;
      moved = false;
      try {
        handle.setPointerCapture(e.pointerId);
      } catch {
        // Ignore
      }
    });

    handle.addEventListener('pointermove', (e) => {
      if (!activeDrag) return;
      if (Math.abs(e.clientY - startY) > 12) moved = true;
    });

    const endDrag = (e: PointerEvent) => {
      if (!activeDrag) return;
      activeDrag = false;
      try {
        if (handle.hasPointerCapture(e.pointerId)) {
          handle.releasePointerCapture(e.pointerId);
        }
      } catch {
        // Ignore
      }
      const dy = e.clientY - startY;
      if (!moved) {
        this.cycleSnap();
        return;
      }
      if (dy < -40) {
        this.setSnap(this.sheetSnap === 'peek' ? 'half' : 'full');
      } else if (dy > 40) {
        this.setSnap(this.sheetSnap === 'full' ? 'half' : 'peek');
      }
    };

    handle.addEventListener('pointerup', endDrag);
    handle.addEventListener('pointercancel', endDrag);
  }

  update(config: WallpaperConfig, canUndo: boolean, canRedo: boolean): void {
    this.latestConfig = config;
    const gen = styleRegistry.require(config.styleId);

    this.undoBtn.disabled = !canUndo;
    this.redoBtn.disabled = !canRedo;

    this.sheetStatusStyle.textContent = gen.name;
    this.sheetStatusSeed.textContent = `#${config.seed}`;

    this.styleCardsWrap.querySelectorAll<HTMLButtonElement>('.style-card').forEach((card) => {
      const active = card.dataset.styleId === config.styleId;
      card.classList.toggle('is-active', active);
      card.setAttribute('aria-pressed', String(active));
    });

    this.sceneCardsWrap.querySelectorAll<HTMLButtonElement>('.scene-pill').forEach((btn) => {
      const sc = SCENE_PRESETS.find((s) => s.id === btn.dataset.sceneId);
      const active = Boolean(
        sc &&
          sc.config.styleId === config.styleId &&
          sc.config.seed === config.seed &&
          JSON.stringify(sc.config.palette) === JSON.stringify(config.palette),
      );
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-pressed', String(active));
    });

    if (document.activeElement !== this.seedInput) {
      this.seedInput.value = config.seed;
    }
    this.seedLockBtn.classList.toggle('is-active', config.seedLocked);
    this.seedLockBtn.setAttribute('aria-pressed', String(config.seedLocked));
    this.seedLockBtn.textContent = config.seedLocked ? 'Locked' : 'Lock';
    this.seedRandomBtn.disabled = config.seedLocked;
    this.seedRandomBtn.title = config.seedLocked
      ? 'Unlock seed to randomise'
      : 'Randomise seed (R)';

    this.ribbonSection.hidden = !gen.capabilities.supportsRibbonControls;
    this.capsuleSection.hidden = !gen.capabilities.supportsCapsuleControls;

    // Capsule segmented controls
    this.capDirBtns.forEach((btn, dir) => {
      const active = config.capsule.direction === dir;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-pressed', String(active));
    });
    this.capFillBtns.forEach((btn, mode) => {
      const active = config.capsule.fillMode === mode;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-pressed', String(active));
    });
    this.capOrderFrontBtn.classList.toggle('is-active', !config.capsule.reverseOrder);
    this.capOrderFrontBtn.setAttribute('aria-pressed', String(!config.capsule.reverseOrder));
    this.capOrderBackBtn.classList.toggle('is-active', config.capsule.reverseOrder);
    this.capOrderBackBtn.setAttribute('aria-pressed', String(config.capsule.reverseOrder));

    // Background controls
    const isSolid = config.background.mode === 'solid';
    const isLinear = config.background.mode === 'gradient';
    const isRadial = config.background.mode === 'radial';
    this.bgSolidBtn.classList.toggle('is-active', isSolid);
    this.bgSolidBtn.setAttribute('aria-pressed', String(isSolid));
    this.bgGradBtn.classList.toggle('is-active', isLinear);
    this.bgGradBtn.setAttribute('aria-pressed', String(isLinear));
    this.bgRadialBtn.classList.toggle('is-active', isRadial);
    this.bgRadialBtn.setAttribute('aria-pressed', String(isRadial));
    this.bgPrimaryPicker.setHex(config.background.primary);
    const hasSecondary = config.background.mode !== 'solid';
    this.bgSecondaryRow.hidden = !hasSecondary;
    this.bgAngleRow.hidden = !hasSecondary;
    this.bgSecondaryPicker.setHex(config.background.secondary);

    for (const s of this.sliders) {
      s.handle.setValue(s.read(config));
    }

    this.paletteEditor.update(config.palette);
    this.exportPanel.updateOutput(config.output);
    if (!this.stickyExportBtn.disabled) {
      this.stickyExportBtn.textContent = `Export ${config.output.format.toUpperCase()} (${config.output.width}×${config.output.height})`;
    }
  }

  setExporting(active: boolean, progress?: ExportProgress): void {
    this.exportPanel.setExporting(active, progress);
    this.stickyExportBtn.disabled = active;
    if (active) {
      this.stickyExportBtn.textContent = progress
        ? `Exporting ${Math.round(progress.percent)}%`
        : 'Exporting…';
    } else if (this.latestConfig) {
      this.stickyExportBtn.textContent = `Export ${this.latestConfig.output.format.toUpperCase()} (${this.latestConfig.output.width}×${this.latestConfig.output.height})`;
    }
  }
}
