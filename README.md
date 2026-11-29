# ChromaFold — Abstract Wallpaper Generator

A zero-backend, offline-ready single-page studio built with **Vite + TypeScript** using **Canvas 2D**, **OffscreenCanvas Web Workers**, and a deterministic seeded PRNG to design and export ultra-HD abstract wallpapers (up to 4K & 8K) for phones and desktops.

## Features

- **Plugin Style Registry**:
  - **Folded Ribbon**: Paper-like curling & folding layers with soft surface gradients, shaded bend walls, bright top-edge catchlights, and a deep bottom vignette.
  - **Layered Waves**: Crisp flat-filled stacked wave bands with smooth Catmull-Rom Bezier contours.
  - Extensible registry (`src/generators/registry.ts`) for adding custom generator plugins.
- **Full Customisation**:
  - Editable colour stops (add, remove, drag/button reorder, colour picker + hex), 7 curated palette presets (`Sunset`, `Midnight`, `Desert`, `Ocean`, `Forest`, `Mono`, `Neon`), and harmonic random palette generation.
  - Deterministic Seed field with randomise & lock controls.
  - Layer count, wave amplitude, frequency, smoothness, band thickness, horizon position, rotation/tilt, solid/gradient background with angle, ribbon fold/shadow/highlight/curl controls, and finishing (`grain` + anti-banding TPDF dithering, `vignette`, `softBlur`, `brightness`, `contrast`, `saturation`).
  - Undo/redo, reset, and **Surprise Me**.
- **Ultra-HD Output & Mobile-First UI**:
  - Device presets (`1290×2796`, `750×1334`, `1080×2400`, `1440×3120`, `2160×3840`, `1920×1080`, `2560×1440`, `3840×2160`, `7680×4320`) and custom dimensions with aspect-ratio lock.
  - Off-thread PNG (lossless) & JPG (quality slider) export with live progress tracking.
  - Live device mockup preview with lock-screen clock safe-area overlay, low-res scrubbing -> sharp release rendering, JSON preset import/export, URL hash sharing, and `localStorage` Recent Creations.
  - Desktop shortcuts: `R` randomise, `S` export, `Z` undo (`Shift+Z` redo).

## Architecture

```text
src/
├── generators/     # StyleRegistry + Folded Ribbon & Layered Waves generator plugins
├── presets/        # Device dimensions, palette presets, and reference scene presets
├── utils/          # Seeded PRNG, OKLab color math, Catmull-Rom Bezier, strip finishing, Web Worker exporter, storage & URL hash
├── workers/        # OffscreenCanvas Web Worker for non-blocking 4K/8K exports
├── ui/             # Preview stage, device mockup, palette editor, export panel, mobile bottom sheet & desktop sidebar
└── tests/          # Unit tests (node --test)
```

## Local Development

```bash
npm install
npm run dev
```

Run tests & production build:

```bash
npm test
npm run build
npm run preview
```

## Adding a New Generator Style (Plugin)

1. Create `src/generators/my-style.ts` implementing `WallpaperGenerator` (`src/types/wallpaper.ts`).
2. Register it in `src/generators/index.ts`:
   ```ts
   import { myStyleGenerator } from './my-style.ts';
   styleRegistry.register(myStyleGenerator);
   ```
3. Add a matching default preset in `src/presets/scenes.ts`.

## Static Hosting & Deployment

`vite.config.ts` uses `base: './'` so the built `dist/` folder works on any subpath or root domain:

- **GitHub Pages**: Push to `main`; `.github/workflows/deploy.yml` runs tests, builds `./dist`, and deploys via `actions/deploy-pages`.
- **Netlify / Cloudflare Pages / Vercel / S3**: Build command `npm run build`, publish directory `dist`.
