# Borno Studio (বর্ণ স্টুডিও)

**Professional Bangla Subtitle Editor — Browser-Based, Offline-First, Zero-AI**

Borno Studio is a full-featured, local-first web application built for Bengali content creators (Facebook Reels, YouTube Shorts, TikTok, Instagram, animation, and educational videos). Import your videos, upload custom Bengali fonts (TTF, OTF, WOFF, WOFF2), edit subtitles manually on a multitrack timeline, apply rich typography and animations, and export MP4 videos with permanently burned-in subtitles — all locally in your browser with **zero AI APIs and zero server uploads**.

---

## Core Features

- **100% Manual Subtitle Editing (Zero AI)**: Full creative control over timing, phrasing, splitting, merging, duplicating, multi-selection, copy/paste, and multi-track layering.
- **Bengali Font Manager**: Upload multiple `.ttf`, `.otf`, `.woff`, `.woff2` Bengali fonts, stored persistently in IndexedDB and registered via the CSS `FontFace` API. Uses native browser shaping (HarfBuzz/CoreText/DirectWrite) with an automatic `letterSpacing: 0px` guard for Bengali Unicode so যুক্তাক্ষর, কার, ফলা, রেফ, য-ফলা, and র-ফলা never break.
- **Professional Multitrack Timeline**: Pointer-driven horizontal drag-and-drop, left/right edge resizing, magnetic boundary snapping, track visibility, track locking, zoom controls, and playhead scrubbing (mouse & touch friendly).
- **Text Style & Word-Level Editor**: Custom font, size, weight, italic, underline, alignment, letter spacing, line height, opacity, rotation, solid/gradient text, rounded background box, outline/stroke, shadow, glow, custom X/Y positioning, and per-word color/size/highlight overrides.
- **20 Built-in Presets + Custom Presets**: Classic, Viral, Cinematic, Cartoon, Islamic, Gaming, and Special categories, plus save/rename/delete your own presets in IndexedDB.
- **12 Animations (Preview + Export Matched)**: Fade In, Fade Out, Pop Up, Bounce, Slide Up, Slide Down, Zoom In, Typewriter, Word by Word, Letter by Letter, Highlight Sweep, and Shake — evaluated identically by both the live Canvas2D preview and the export compositor.
- **Real Video Export (MP4 H.264 + AAC)**: Canvas2D compositor (`requestVideoFrameCallback` synced) + Web Audio preservation + FFmpeg.wasm Web Worker transcoding with real runtime `-encoders`/`-filters` capability probing, local-first offline `/ffmpeg/` support, strict MP4 enforcement (never silently returns WebM), progress, cancellation, and Android memory cleanup.
- **Project Management & Backups**: Auto-save to IndexedDB, recent projects, rename/duplicate/delete, and versioned JSON & ZIP (with custom fonts) import/export.
- **Undo/Redo (60-action history)**: Tracks all text, timing, style, animation, and track edits without polluting history with playback frames.
- **Bilingual UI**: Bengali (default) and English switcher, plus Dark (default) and Light theme toggle.
- **Responsive Desktop, Tablet & Mobile Layout**: Dedicated mobile bottom tab bar and slide-up sheets.

---

## Requirements

- **Node.js** `>= 18.0.0` (Node 18 LTS, 20 LTS, or 22 LTS)
- **npm** `>= 9.0.0`
- Modern browser (Chrome 94+, Edge 94+, Firefox 105+, Safari 16+, or Chrome for Android)

---

## Installation & Commands

```bash
unzip borno-studio-fixed.zip
cd borno-studio
npm install
# Optional (recommended for 100% offline / Termux MP4 export):
npm run setup:ffmpeg
```

### Development Server & LAN Wi-Fi Access

```bash
# Local development
npm run dev

# Accessible from another device (phone/tablet) on the same Wi-Fi network
npm run dev -- --host 0.0.0.0
```

Find your local IP address (`ip a` / `ifconfig` on Linux/Termux, `ipconfig` on Windows) and open `http://<YOUR_LOCAL_IP>:5173` on another device on the same Wi-Fi.

### Typecheck, Tests & Production Build

```bash
npm run typecheck
npm test
npm run build
npm run preview
```

For browser-level E2E tests on desktop/CI:

```bash
npx playwright install chromium
npm run test:e2e
```

---

## Android Termux Setup

```bash
pkg update
pkg install nodejs-lts git unzip -y
unzip borno-studio-fixed.zip
cd borno-studio
PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD=1 npm install
npm run setup:ffmpeg
npm run dev -- --host 0.0.0.0
```

Open **Chrome for Android** and visit `http://localhost:5173`.

---

## Video Export Behavior & Limitations

1. **Strict MP4 (H.264 + AAC) Default**: Borno Studio will **not** silently return a `.webm` file when MP4 is requested. If FFmpeg.wasm is unavailable offline and your browser does not support native MP4 `MediaRecorder`, the Export Modal displays an explicit error with recovery instructions (`npm run setup:ffmpeg`). You may explicitly check **"Allow WebM fallback"** if you want WebM output.
2. **Offline FFmpeg.wasm**: Running `npm run setup:ffmpeg` copies `ffmpeg-core.js` and `ffmpeg-core.wasm` from `node_modules/@ffmpeg/core/dist/esm/` into `public/ffmpeg/`. The export worker checks `/ffmpeg/` first and falls back to CDN only if local files are absent.
3. **Android Memory Guidance**: Exporting 1080p 60fps videos on low-RAM Android devices can exceed browser memory limits. Borno Studio estimates peak RAM in the Export Modal and frees canvas/track/worker buffers after each job; for long mobile videos, use **720p / 30fps / Fast or Balanced**.
4. **COOP/COEP Headers**: Configured in `vite.config.ts` for local dev/preview. For Netlify, add `Cross-Origin-Opener-Policy: same-origin` and `Cross-Origin-Embedder-Policy: require-corp` in `public/_headers`.

See `CHANGELOG.md` for the full list of fixes (v1.1.0 engineering audit, v1.1.1 test repair).
