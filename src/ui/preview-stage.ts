import type { WallpaperConfig } from '../types/wallpaper.ts';
import { relativeLuminance } from '../utils/color.ts';
import { renderWallpaper } from '../utils/renderer.ts';

export interface PreviewStageCallbacks {
  onToggleLockScreen(enabled: boolean): void;
  onToggleMockupFrame(enabled: boolean): void;
}

export class PreviewStage {
  readonly element: HTMLElement;
  private readonly callbacks: PreviewStageCallbacks;

  private canvas!: HTMLCanvasElement;
  private mirrorImg!: HTMLImageElement;
  private screenBox!: HTMLDivElement;
  private deviceFrame!: HTMLDivElement;
  private lockOverlay!: HTMLDivElement;
  private dimBadge!: HTMLSpanElement;
  private qualityBadge!: HTMLSpanElement;
  private lockBtn!: HTMLButtonElement;
  private frameBtn!: HTMLButtonElement;
  private clockToneBtn!: HTMLButtonElement;
  private stageBody!: HTMLDivElement;

  private showLockScreen = true;
  private portraitLockPref = true;
  private lastOrientation: 'portrait' | 'landscape' | null = null;
  private lastAutoBg = '';
  private showMockupFrame = true;
  private darkClockInk = false;
  private lastConfig: WallpaperConfig | null = null;
  private lastRenderedQuality: 'draft' | 'preview' = 'preview';

  private rafId: number | null = null;
  private sharpTimerId: number | null = null;
  private pendingConfig: WallpaperConfig | null = null;

  private resizeObserver: ResizeObserver | null = null;

  constructor(callbacks: PreviewStageCallbacks) {
    this.callbacks = callbacks;
    this.element = document.createElement('main');
    this.element.className = 'preview-stage';
    this.buildDOM();
  }

  private buildDOM(): void {
    const toolbar = document.createElement('header');
    toolbar.className = 'preview-toolbar';

    const leftGroup = document.createElement('div');
    leftGroup.className = 'preview-toolbar-group';

    this.dimBadge = document.createElement('span');
    this.dimBadge.className = 'dim-badge num';
    this.dimBadge.textContent = '1290 × 2796';

    this.qualityBadge = document.createElement('span');
    this.qualityBadge.className = 'quality-badge';
    this.qualityBadge.textContent = 'Sharp';

    leftGroup.append(this.dimBadge, this.qualityBadge);

    const rightGroup = document.createElement('div');
    rightGroup.className = 'preview-toolbar-group';

    this.frameBtn = document.createElement('button');
    this.frameBtn.type = 'button';
    this.frameBtn.className = 'toggle-pill is-active';
    this.frameBtn.textContent = 'Device frame';
    this.frameBtn.setAttribute('aria-pressed', 'true');
    this.frameBtn.addEventListener('click', () => {
      this.showMockupFrame = !this.showMockupFrame;
      this.frameBtn.classList.toggle('is-active', this.showMockupFrame);
      this.frameBtn.setAttribute('aria-pressed', String(this.showMockupFrame));
      this.callbacks.onToggleMockupFrame(this.showMockupFrame);
      this.updateFrameLayout();
    });

    this.lockBtn = document.createElement('button');
    this.lockBtn.type = 'button';
    this.lockBtn.className = 'toggle-pill is-active';
    this.lockBtn.textContent = 'Lock screen';
    this.lockBtn.setAttribute('aria-pressed', 'true');
    this.lockBtn.addEventListener('click', () => {
      this.showLockScreen = !this.showLockScreen;
      const isPortrait = this.lastConfig ? this.lastConfig.output.height >= this.lastConfig.output.width : true;
      if (isPortrait) {
        this.portraitLockPref = this.showLockScreen;
      }
      this.lockBtn.classList.toggle('is-active', this.showLockScreen);
      this.lockBtn.setAttribute('aria-pressed', String(this.showLockScreen));
      this.clockToneBtn.hidden = !this.showLockScreen;
      this.callbacks.onToggleLockScreen(this.showLockScreen);
      this.updateOverlayVisibility();
    });

    this.clockToneBtn = document.createElement('button');
    this.clockToneBtn.type = 'button';
    this.clockToneBtn.className = 'toggle-pill';
    this.clockToneBtn.textContent = 'Dark clock';
    this.clockToneBtn.setAttribute('aria-pressed', 'false');
    this.clockToneBtn.title = 'Toggle dark lock-screen text for light wallpapers';
    this.clockToneBtn.addEventListener('click', () => {
      this.darkClockInk = !this.darkClockInk;
      this.clockToneBtn.classList.toggle('is-active', this.darkClockInk);
      this.clockToneBtn.setAttribute('aria-pressed', String(this.darkClockInk));
      this.lockOverlay.classList.toggle('is-dark-ink', this.darkClockInk);
    });

    rightGroup.append(this.frameBtn, this.lockBtn, this.clockToneBtn);
    toolbar.append(leftGroup, rightGroup);

    this.stageBody = document.createElement('div');
    this.stageBody.className = 'preview-stage-body';

    this.deviceFrame = document.createElement('div');
    this.deviceFrame.className = 'device-mockup is-phone';

    this.screenBox = document.createElement('div');
    this.screenBox.className = 'device-screen';

    this.mirrorImg = document.createElement('img');
    this.mirrorImg.className = 'preview-mirror-img';
    this.mirrorImg.alt = 'Live generated abstract wallpaper preview';

    this.canvas = document.createElement('canvas');
    this.canvas.className = 'preview-canvas';
    this.canvas.dataset.renderQuality = 'preview';
    this.canvas.setAttribute('aria-label', 'Live generated abstract wallpaper canvas');

    this.lockOverlay = document.createElement('div');
    this.lockOverlay.className = 'lockscreen-overlay';
    this.lockOverlay.innerHTML = `
      <div class="lock-statusbar">
        <span class="lock-carrier num">9:41</span>
        <div class="lock-dynamic-island" aria-hidden="true"></div>
        <span class="lock-status-icons" aria-hidden="true">
          <svg width="16" height="10" viewBox="0 0 16 10" fill="currentColor" aria-hidden="true"><rect x="0" y="6" width="2.5" height="4" rx="0.6"/><rect x="4" y="4" width="2.5" height="6" rx="0.6"/><rect x="8" y="2" width="2.5" height="8" rx="0.6"/><rect x="12" y="0" width="2.5" height="10" rx="0.6"/></svg>
          <svg width="20" height="10" viewBox="0 0 20 10" fill="none" aria-hidden="true"><rect x="0.7" y="0.7" width="16.6" height="8.6" rx="2.2" stroke="currentColor" stroke-width="1.2"/><rect x="2.2" y="2.2" width="12.5" height="5.6" rx="1" fill="currentColor"/><path d="M18.5 3.4V6.6" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"/></svg>
        </span>
      </div>
      <div class="lock-safe-zone" aria-hidden="true">
        <div class="lock-date">Sunday, Nov 29</div>
        <div class="lock-time num">9:41</div>
        <div class="lock-safe-label">Clock safe area</div>
      </div>
      <div class="lock-bottom-controls" aria-hidden="true">
        <div class="lock-quick-pill">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M9 18h6M10 22h4M8 2h8l-1 6 2 3v3H7v-3l2-3-1-6z"/></svg>
        </div>
        <div class="lock-home-indicator"></div>
        <div class="lock-quick-pill">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z"/><circle cx="12" cy="13" r="4"/></svg>
        </div>
      </div>
    `;

    this.screenBox.append(this.mirrorImg, this.canvas, this.lockOverlay);
    this.deviceFrame.appendChild(this.screenBox);
    this.stageBody.appendChild(this.deviceFrame);
    this.element.append(toolbar, this.stageBody);

    if (typeof ResizeObserver !== 'undefined') {
      this.resizeObserver = new ResizeObserver(() => {
        this.updateFrameLayout();
        if (this.lastConfig && this.lastRenderedQuality === 'preview') {
          this.scheduleRender(this.lastConfig, 'sharp');
        }
      });
      this.resizeObserver.observe(this.stageBody);
    }
    window.addEventListener('resize', this.onWindowResize);
  }

  private readonly onWindowResize = (): void => {
    this.updateFrameLayout();
  };

  private updateFrameLayout(): void {
    if (!this.lastConfig) return;
    const { width, height } = this.lastConfig.output;
    const isPortrait = height >= width;
    const aspect = width / Math.max(1, height);

    this.deviceFrame.classList.toggle('is-phone', isPortrait && this.showMockupFrame);
    this.deviceFrame.classList.toggle('is-desktop', !isPortrait && this.showMockupFrame);
    this.deviceFrame.classList.toggle('is-frameless', !this.showMockupFrame);

    const rect = this.stageBody.getBoundingClientRect();
    const isNarrow = window.innerWidth < 960;
    const padX = this.showMockupFrame ? (isNarrow ? 24 : isPortrait ? 40 : 36) : 16;
    const padY = this.showMockupFrame ? (isNarrow ? 20 : isPortrait ? 40 : 44) : 16;
    const availW = Math.max(110, rect.width - padX);
    const availH = Math.max(110, rect.height - padY);

    let fitW = availW;
    let fitH = fitW / aspect;
    if (fitH > availH) {
      fitH = availH;
      fitW = fitH * aspect;
    }

    this.deviceFrame.dataset.orientation = isPortrait ? 'portrait' : 'landscape';
    this.deviceFrame.style.setProperty('--wp-aspect', aspect.toFixed(6));
    this.screenBox.style.width = `${Math.round(fitW)}px`;
    this.screenBox.style.height = `${Math.round(fitH)}px`;

    const nextOrientation = isPortrait ? 'portrait' : 'landscape';
    if (this.lastOrientation !== nextOrientation) {
      this.lastOrientation = nextOrientation;
      const nextShow = nextOrientation === 'portrait' ? this.portraitLockPref : false;
      if (this.showLockScreen !== nextShow) {
        this.showLockScreen = nextShow;
        this.lockBtn.classList.toggle('is-active', this.showLockScreen);
        this.lockBtn.setAttribute('aria-pressed', String(this.showLockScreen));
        this.clockToneBtn.hidden = !this.showLockScreen;
        this.callbacks.onToggleLockScreen(this.showLockScreen);
      }
    }

    this.updateOverlayVisibility();
  }

  private updateOverlayVisibility(): void {
    const isPortrait = this.lastConfig
      ? this.lastConfig.output.height >= this.lastConfig.output.width
      : true;
    this.lockOverlay.classList.toggle('is-visible', this.showLockScreen);
    this.lockOverlay.classList.toggle('is-compact', !isPortrait);
  }

  scheduleRender(config: WallpaperConfig, mode: 'scrub' | 'sharp'): void {
    this.lastConfig = config;
    this.pendingConfig = config;

    if (config.background.primary !== this.lastAutoBg) {
      this.lastAutoBg = config.background.primary;
      const shouldDarkInk = relativeLuminance(config.background.primary) > 0.36;
      if (this.darkClockInk !== shouldDarkInk) {
        this.darkClockInk = shouldDarkInk;
        this.clockToneBtn.classList.toggle('is-active', shouldDarkInk);
        this.clockToneBtn.setAttribute('aria-pressed', String(shouldDarkInk));
        this.lockOverlay.classList.toggle('is-dark-ink', shouldDarkInk);
      }
    }

    this.updateFrameLayout();

    if (mode === 'scrub') {
      if (this.sharpTimerId !== null) {
        window.clearTimeout(this.sharpTimerId);
      }
      if (this.rafId === null) {
        this.rafId = window.requestAnimationFrame(() => {
          this.rafId = null;
          if (this.pendingConfig) {
            this.drawNow(this.pendingConfig, 'draft');
          }
        });
      }
      this.sharpTimerId = window.setTimeout(() => {
        this.sharpTimerId = null;
        if (this.pendingConfig) {
          this.drawNow(this.pendingConfig, 'preview');
        }
      }, 150);
      return;
    }

    if (this.sharpTimerId !== null) {
      window.clearTimeout(this.sharpTimerId);
      this.sharpTimerId = null;
    }
    if (this.rafId !== null) {
      window.cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    this.rafId = window.requestAnimationFrame(() => {
      this.rafId = null;
      if (this.pendingConfig) {
        this.drawNow(this.pendingConfig, 'preview');
      }
    });
  }

  private drawNow(config: WallpaperConfig, quality: 'draft' | 'preview'): void {
    const outW = config.output.width;
    const outH = config.output.height;
    const aspect = outW / Math.max(1, outH);

    let targetMaxDim: number;
    if (quality === 'draft') {
      targetMaxDim = 420;
    } else {
      const boxW = this.screenBox.clientWidth || 420;
      const boxH = this.screenBox.clientHeight || 840;
      const dpr = Math.min(window.devicePixelRatio || 1, 2.25);
      targetMaxDim = Math.min(1600, Math.max(720, Math.round(Math.max(boxW, boxH) * dpr)));
    }

    const renderW =
      aspect >= 1
        ? Math.min(outW, targetMaxDim)
        : Math.max(120, Math.round(Math.min(outH, targetMaxDim) * aspect));
    const renderH =
      aspect >= 1
        ? Math.max(120, Math.round(Math.min(outW, targetMaxDim) / aspect))
        : Math.min(outH, targetMaxDim);

    if (this.canvas.width !== renderW || this.canvas.height !== renderH) {
      this.canvas.width = renderW;
      this.canvas.height = renderH;
    }

    const ctx = this.canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return;

    renderWallpaper(ctx, config, { width: renderW, height: renderH, quality });
    this.lastRenderedQuality = quality;
    this.canvas.dataset.renderQuality = quality;
    this.dimBadge.textContent = `${outW} × ${outH}`;
    this.qualityBadge.textContent = quality === 'draft' ? 'Draft' : 'Sharp';
    this.qualityBadge.dataset.quality = quality;

    if (quality === 'preview') {
      this.mirrorImg.src = this.canvas.toDataURL('image/png');
    } else {
      this.mirrorImg.src = this.canvas.toDataURL('image/jpeg', 0.82);
    }
  }

  destroy(): void {
    window.removeEventListener('resize', this.onWindowResize);
    this.resizeObserver?.disconnect();
    if (this.rafId !== null) window.cancelAnimationFrame(this.rafId);
    if (this.sharpTimerId !== null) window.clearTimeout(this.sharpTimerId);
  }
}
