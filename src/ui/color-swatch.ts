import { normalizeHex } from '../utils/color.ts';

export interface SwatchPickerHandle {
  element: HTMLDivElement;
  colorInput: HTMLInputElement;
  hexInput: HTMLInputElement;
  setHex(hex: string): void;
}

/**
 * Reusable swatch + hex input pair that paints a crisp visual swatch across all engines
 * while retaining native `<input type="color">` picker interaction.
 */
export function createSwatchColorPicker(options: {
  initialHex: string;
  label: string;
  onInput: (hex: string) => void;
  onChange: (hex: string) => void;
}): SwatchPickerHandle {
  const norm = normalizeHex(options.initialHex);

  const wrap = document.createElement('div');
  wrap.className = 'color-field-inputs';

  const swatchLabel = document.createElement('label');
  swatchLabel.className = 'swatch-picker-wrap';
  swatchLabel.style.backgroundColor = norm;

  const colorInput = document.createElement('input');
  colorInput.type = 'color';
  colorInput.className = 'stop-color-input';
  colorInput.value = norm;
  colorInput.ariaLabel = options.label;
  swatchLabel.appendChild(colorInput);

  const hexInput = document.createElement('input');
  hexInput.type = 'text';
  hexInput.className = 'stop-hex-input';
  hexInput.value = norm;
  hexInput.maxLength = 7;
  hexInput.spellcheck = false;
  hexInput.ariaLabel = `${options.label} hex`;

  const syncVisual = (hex: string) => {
    const clean = normalizeHex(hex);
    swatchLabel.style.backgroundColor = clean;
    if (document.activeElement !== colorInput) colorInput.value = clean;
    if (document.activeElement !== hexInput) hexInput.value = clean;
  };

  colorInput.addEventListener('input', () => {
    const val = normalizeHex(colorInput.value);
    swatchLabel.style.backgroundColor = val;
    hexInput.value = val;
    options.onInput(val);
  });

  colorInput.addEventListener('change', () => {
    const val = normalizeHex(colorInput.value);
    swatchLabel.style.backgroundColor = val;
    hexInput.value = val;
    options.onChange(val);
  });

  hexInput.addEventListener('change', () => {
    const val = normalizeHex(hexInput.value);
    swatchLabel.style.backgroundColor = val;
    hexInput.value = val;
    colorInput.value = val;
    options.onChange(val);
  });

  wrap.append(swatchLabel, hexInput);

  return {
    element: wrap,
    colorInput,
    hexInput,
    setHex: syncVisual,
  };
}
