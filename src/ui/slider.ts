import { clamp } from '../utils/color.ts';

export interface SliderControlOptions {
  label: string;
  min: number;
  max: number;
  step: number;
  initial?: number;
  format: (value: number) => string;
  defaultResetValue?: number;
  onInput: (value: number) => void;
  onChange: (value: number) => void;
}

export interface SliderControlHandle {
  element: HTMLDivElement;
  setValue(value: number): void;
  getValue(): number;
}

function quantize(raw: number, min: number, max: number, step: number): number {
  const clamped = clamp(raw, min, max);
  const steps = Math.round((clamped - min) / step);
  const snapped = min + steps * step;
  const decimals = (String(step).split('.')[1] ?? '').length;
  return clamp(Number(snapped.toFixed(decimals)), min, max);
}

/**
 * Tactile, touch-friendly slider with custom painted track/fill/thumb, pointer drag,
 * keyboard arrow support, and double-click value reset.
 */
export function createSliderControl(options: SliderControlOptions): SliderControlHandle {
  const { label, min, max, step, format, defaultResetValue, onInput, onChange } = options;
  let currentValue = quantize(options.initial ?? min, min, max, step);

  const wrap = document.createElement('div');
  wrap.className = 'control-row';

  const head = document.createElement('div');
  head.className = 'control-header';

  const labelEl = document.createElement('span');
  labelEl.className = 'control-label';
  labelEl.textContent = label;

  const valueEl = document.createElement('span');
  valueEl.className = 'control-value';
  valueEl.textContent = format(currentValue);

  if (defaultResetValue !== undefined) {
    valueEl.title = 'Double-click to reset';
    valueEl.classList.add('is-resettable');
    valueEl.addEventListener('dblclick', () => {
      setValue(defaultResetValue);
      onChange(currentValue);
    });
  }

  head.append(labelEl, valueEl);

  const trackWrap = document.createElement('div');
  trackWrap.className = 'slider-shell';
  trackWrap.tabIndex = 0;
  trackWrap.setAttribute('role', 'slider');
  trackWrap.setAttribute('aria-label', label);
  trackWrap.setAttribute('aria-valuemin', String(min));
  trackWrap.setAttribute('aria-valuemax', String(max));
  trackWrap.setAttribute('aria-valuenow', String(currentValue));

  const trackBg = document.createElement('div');
  trackBg.className = 'slider-track';

  const trackFill = document.createElement('div');
  trackFill.className = 'slider-fill';

  const thumb = document.createElement('div');
  thumb.className = 'slider-thumb';

  trackBg.appendChild(trackFill);
  trackWrap.append(trackBg, thumb);
  wrap.append(head, trackWrap);

  const syncVisual = () => {
    const pct = max > min ? ((currentValue - min) / (max - min)) * 100 : 0;
    const clampedPct = clamp(pct, 0, 100);
    trackFill.style.width = `${clampedPct}%`;
    thumb.style.left = `${clampedPct}%`;
    valueEl.textContent = format(currentValue);
    trackWrap.setAttribute('aria-valuenow', String(currentValue));
  };

  const setValue = (val: number) => {
    currentValue = quantize(val, min, max, step);
    syncVisual();
  };

  const updateFromClientX = (clientX: number, commit: boolean) => {
    const rect = trackBg.getBoundingClientRect();
    const frac = rect.width > 0 ? (clientX - rect.left) / rect.width : 0;
    const raw = min + clamp(frac, 0, 1) * (max - min);
    const next = quantize(raw, min, max, step);
    const changed = next !== currentValue;
    currentValue = next;
    syncVisual();
    if (commit) {
      onChange(currentValue);
    } else if (changed) {
      onInput(currentValue);
    }
  };

  let dragging = false;
  trackWrap.addEventListener('pointerdown', (e) => {
    dragging = true;
    trackWrap.classList.add('is-dragging');
    try {
      trackWrap.setPointerCapture(e.pointerId);
    } catch {
      // Ignore synthetic events without active browser pointer capture
    }
    updateFromClientX(e.clientX, false);
  });

  trackWrap.addEventListener('pointermove', (e) => {
    if (!dragging) return;
    updateFromClientX(e.clientX, false);
  });

  const finishDrag = (e: PointerEvent) => {
    if (!dragging) return;
    dragging = false;
    trackWrap.classList.remove('is-dragging');
    try {
      if (trackWrap.hasPointerCapture(e.pointerId)) {
        trackWrap.releasePointerCapture(e.pointerId);
      }
    } catch {
      // Ignore
    }
    updateFromClientX(e.clientX, true);
  };

  trackWrap.addEventListener('pointerup', finishDrag);
  trackWrap.addEventListener('pointercancel', finishDrag);

  trackWrap.addEventListener('keydown', (e) => {
    let delta = 0;
    if (e.key === 'ArrowRight' || e.key === 'ArrowUp') delta = step;
    else if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') delta = -step;
    else if (e.key === 'PageUp') delta = step * 5;
    else if (e.key === 'PageDown') delta = -step * 5;
    if (delta === 0) return;
    e.preventDefault();
    setValue(currentValue + delta);
    onChange(currentValue);
  });

  syncVisual();

  return {
    element: wrap,
    setValue,
    getValue: () => currentValue,
  };
}
