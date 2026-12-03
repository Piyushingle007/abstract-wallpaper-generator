import { PALETTE_PRESETS } from '../presets/palettes.ts';
import type { BackgroundSettings, PalettePreset } from '../types/wallpaper.ts';
import { generateHarmonicPalette, mixHex } from '../utils/color.ts';
import { createPRNG } from '../utils/prng.ts';
import { createSwatchColorPicker, type SwatchPickerHandle } from './color-swatch.ts';
import { ICON_SVG } from './icons.ts';

export interface PaletteEditorCallbacks {
  onPaletteChange(palette: string[], commit: boolean, suggestedBg?: BackgroundSettings): void;
}

export class PaletteEditor {
  readonly element: HTMLElement;
  private palette: string[] = [];
  private readonly callbacks: PaletteEditorCallbacks;
  private stopsContainer!: HTMLDivElement;
  private presetsRow!: HTMLDivElement;
  private addBtn!: HTMLButtonElement;
  private dragIndex: number | null = null;
  private stopHandles: SwatchPickerHandle[] = [];

  constructor(callbacks: PaletteEditorCallbacks) {
    this.callbacks = callbacks;
    this.element = document.createElement('div');
    this.element.className = 'palette-editor';
    this.buildShell();
  }

  private buildShell(): void {
    const presetsHeader = document.createElement('div');
    presetsHeader.className = 'sub-row-header';
    presetsHeader.innerHTML = `<span class="sub-label">Palette presets</span>`;

    const randomBtn = document.createElement('button');
    randomBtn.type = 'button';
    randomBtn.className = 'chip-btn';
    randomBtn.textContent = 'Random palette';
    randomBtn.addEventListener('click', () => {
      const prng = createPRNG(`${Date.now()}-${Math.random()}`);
      const gen = generateHarmonicPalette(prng);
      this.callbacks.onPaletteChange(gen.colors, true, {
        mode: 'gradient',
        primary: gen.bgPrimary,
        secondary: gen.bgSecondary,
        angle: 180,
      });
    });
    presetsHeader.appendChild(randomBtn);

    this.presetsRow = document.createElement('div');
    this.presetsRow.className = 'palette-presets-grid';

    for (const preset of PALETTE_PRESETS) {
      const btn = this.createPresetButton(preset);
      this.presetsRow.appendChild(btn);
    }

    const stopsHeader = document.createElement('div');
    stopsHeader.className = 'sub-row-header';
    stopsHeader.innerHTML = `<span class="sub-label">Colour stops <span class="muted-hint">(start to end)</span></span>`;

    const stopHeaderBtns = document.createElement('div');
    stopHeaderBtns.className = 'sub-row-actions';

    const reverseBtn = document.createElement('button');
    reverseBtn.type = 'button';
    reverseBtn.className = 'chip-btn';
    reverseBtn.textContent = 'Reverse';
    reverseBtn.title = 'Reverse colour stop order';
    reverseBtn.addEventListener('click', () => {
      if (this.palette.length < 2) return;
      this.callbacks.onPaletteChange([...this.palette].reverse(), true);
    });

    this.addBtn = document.createElement('button');
    this.addBtn.type = 'button';
    this.addBtn.className = 'chip-btn';
    this.addBtn.textContent = '+ Add stop';
    this.addBtn.addEventListener('click', () => {
      if (this.palette.length >= 12) return;
      const last = this.palette[this.palette.length - 1] ?? '#FF8844';
      const prev = this.palette[this.palette.length - 2] ?? last;
      const newStop = mixHex(prev, last, 0.5);
      const next = [...this.palette, newStop];
      this.callbacks.onPaletteChange(next, true);
    });

    stopHeaderBtns.append(reverseBtn, this.addBtn);
    stopsHeader.appendChild(stopHeaderBtns);

    this.stopsContainer = document.createElement('div');
    this.stopsContainer.className = 'stops-list';

    this.element.append(presetsHeader, this.presetsRow, stopsHeader, this.stopsContainer);
  }

  private createPresetButton(preset: PalettePreset): HTMLButtonElement {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'palette-preset-pill';
    btn.dataset.presetId = preset.id;

    const strip = document.createElement('span');
    strip.className = 'preset-swatch-strip';
    strip.style.background = `linear-gradient(90deg, ${preset.colors.join(', ')})`;

    const label = document.createElement('span');
    label.className = 'preset-name';
    label.textContent = preset.name;

    btn.append(strip, label);
    btn.addEventListener('click', () => {
      this.callbacks.onPaletteChange([...preset.colors], true, preset.suggestedBg);
    });
    return btn;
  }

  update(nextPalette: readonly string[]): void {
    const sameLength = nextPalette.length === this.palette.length;
    const sameValues = sameLength && nextPalette.every((c, i) => c === this.palette[i]);
    if (sameValues) return;

    this.palette = [...nextPalette];
    this.addBtn.disabled = this.palette.length >= 12;

    const activeKey = this.palette.join(',');
    const pills = this.presetsRow.querySelectorAll<HTMLButtonElement>('.palette-preset-pill');
    pills.forEach((pill) => {
      const preset = PALETTE_PRESETS.find((p) => p.id === pill.dataset.presetId);
      const active = Boolean(preset && preset.colors.join(',') === activeKey);
      pill.classList.toggle('is-active', active);
      pill.setAttribute('aria-pressed', String(active));
    });

    const activeEl = document.activeElement;
    if (sameLength && activeEl && this.stopsContainer.contains(activeEl)) {
      this.stopHandles.forEach((h, idx) => h.setHex(this.palette[idx]));
      return;
    }

    this.renderStops();
  }

  private renderStops(): void {
    this.stopsContainer.innerHTML = '';
    this.stopHandles = [];

    this.palette.forEach((hex, index) => {
      const row = document.createElement('div');
      row.className = 'stop-row';
      row.draggable = true;
      row.dataset.index = String(index);

      const handle = document.createElement('span');
      handle.className = 'drag-handle';
      handle.title = 'Drag to reorder';
      handle.innerHTML = ICON_SVG.grip;

      const picker = createSwatchColorPicker({
        initialHex: hex,
        label: `Colour stop ${index + 1}`,
        onInput: (val) => {
          this.palette[index] = val;
          this.callbacks.onPaletteChange([...this.palette], false);
        },
        onChange: (val) => {
          this.palette[index] = val;
          this.callbacks.onPaletteChange([...this.palette], true);
        },
      });
      this.stopHandles.push(picker);

      const actions = document.createElement('div');
      actions.className = 'stop-actions';

      const upBtn = document.createElement('button');
      upBtn.type = 'button';
      upBtn.className = 'icon-mini-btn';
      upBtn.title = 'Move up';
      upBtn.ariaLabel = `Move stop ${index + 1} up`;
      upBtn.innerHTML = ICON_SVG.up;
      upBtn.disabled = index === 0;
      upBtn.addEventListener('click', () => this.moveStop(index, index - 1));

      const downBtn = document.createElement('button');
      downBtn.type = 'button';
      downBtn.className = 'icon-mini-btn';
      downBtn.title = 'Move down';
      downBtn.ariaLabel = `Move stop ${index + 1} down`;
      downBtn.innerHTML = ICON_SVG.down;
      downBtn.disabled = index === this.palette.length - 1;
      downBtn.addEventListener('click', () => this.moveStop(index, index + 1));

      const removeBtn = document.createElement('button');
      removeBtn.type = 'button';
      removeBtn.className = 'icon-mini-btn danger';
      removeBtn.title = 'Remove stop';
      removeBtn.ariaLabel = `Remove stop ${index + 1}`;
      removeBtn.innerHTML = ICON_SVG.close;
      removeBtn.disabled = this.palette.length <= 2;
      removeBtn.addEventListener('click', () => {
        if (this.palette.length <= 2) return;
        const next = this.palette.filter((_, i) => i !== index);
        this.callbacks.onPaletteChange(next, true);
      });

      row.addEventListener('dragstart', () => {
        this.dragIndex = index;
        row.classList.add('is-dragging');
      });
      row.addEventListener('dragend', () => {
        this.dragIndex = null;
        row.classList.remove('is-dragging');
      });
      row.addEventListener('dragover', (e) => {
        e.preventDefault();
        row.classList.add('is-drag-over');
      });
      row.addEventListener('dragleave', () => {
        row.classList.remove('is-drag-over');
      });
      row.addEventListener('drop', (e) => {
        e.preventDefault();
        row.classList.remove('is-drag-over');
        if (this.dragIndex !== null && this.dragIndex !== index) {
          this.moveStop(this.dragIndex, index);
        }
      });

      actions.append(upBtn, downBtn, removeBtn);
      row.append(handle, picker.element, actions);
      this.stopsContainer.appendChild(row);
    });
  }

  private moveStop(from: number, to: number): void {
    if (to < 0 || to >= this.palette.length || from === to) return;
    const next = [...this.palette];
    const [moved] = next.splice(from, 1);
    next.splice(to, 0, moved);
    this.callbacks.onPaletteChange(next, true);
  }
}
