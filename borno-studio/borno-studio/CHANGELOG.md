# Changelog

## v1.3.0 — Android App (Capacitor + GitHub Actions APK Build)

- **Capacitor Android Integration (`capacitor.config.json`, `package.json`)**: Added `@capacitor/core`, `@capacitor/cli`, and `@capacitor/android` (`^6.2.0`) with HTTPS Android WebView scheme (`com.bornostudio.app`) and helper scripts (`cap:sync`, `android:prepare`).
- **Automated GitHub Actions APK Pipeline (`.github/workflows/android.yml`)**: Automatically installs dependencies, bundles offline FFmpeg.wasm (`npm run setup:ffmpeg`), runs unit tests, builds `dist/`, initializes Capacitor Android, enables `android:largeHeap="true"` and media storage permissions, installs Borno Studio launcher icons, and outputs a downloadable `BornoStudio-debug.apk` artifact on every push or manual workflow run.
- **PWA Manifest & App Icons (`public/manifest.webmanifest`, `public/icons/icon-192.png`, `public/icons/icon-512.png`, `index.html`)**: Added standalone mobile web app manifest, `viewport-fit=cover`, and high-resolution Borno Studio launcher icons.

---

## v1.2.1 — Mobile Viewport & Quick Font Access Fix

- **Fixed Mobile Bottom Navigation Cut-Off (`src/App.tsx`, `src/styles/index.css`)**: Replaced `h-screen` (`100vh`) with `h-full` backed by `100dvh` so the mobile bottom tab bar (`মিডিয়া`, `সাবটাইটেল`, `ফন্ট`, `প্রিসেট`, `প্রজেক্ট`, `ইনস্পেক্টর`) is no longer clipped below Android browser toolbars (Brave/Chrome).
- **Added Top Toolbar Fonts Shortcut & Fixed Mobile Header Overlap (`src/components/layout/TopToolbar.tsx`)**: Added a one-tap **ফন্ট / Fonts** button directly in the top toolbar with a custom font count badge, and hid the truncated project name on extra-narrow mobile viewports so it no longer overlaps the Undo button.
- **Improved Mobile Timeline Height (`src/components/timeline/MultitrackTimeline.tsx`)**: Adjusted mobile timeline height (`h-44 sm:h-52 md:h-56`) for cleaner vertical balance.

---

## v1.2.0 — Custom Font Upload & Typography Upgrade

Enhances Borno Studio's custom font workflow so users can upload and apply any TTF, OTF, WOFF, WOFF2, or ZIP font pack effortlessly on both desktop and mobile browsers.

### Added
- **Direct Custom Font Upload in Style Inspector** (`src/components/styles/StyleInspector.tsx`): Upload custom fonts right from the Text tab and immediately apply them to the selected subtitle(s), with a live font preview strip, quick Font Manager shortcut, and one-click "Apply to All Subtitles" button.
- **ZIP Font Pack Extraction** (`src/utils/fontArchive.ts`, `src/stores/useFontStore.ts`): Automatically extracts `.ttf`, `.otf`, `.woff`, and `.woff2` files from uploaded `.zip` font archives (ignoring `__MACOSX` metadata).
- **Upgraded Font Manager** (`src/components/fonts/FontManagerPanel.tsx`): Added drag-and-drop upload, Android-friendly file picker `accept` list, custom live preview text input, format filter pills (`All`, `TTF`, `OTF`, `WOFF`, `WOFF2`), loaded/failed status indicators, and explicit **Apply** / **Apply to All** actions.
- **Word-Level Custom Font Support** (`src/types/index.ts`, `src/services/rendering/subtitleRenderer.ts`, `src/components/styles/StyleInspector.tsx`, `src/services/export/exportEngine.ts`, `src/features/project/projectBackup.ts`): Assign distinct custom fonts to individual words inside a subtitle, with full preview, export, and ZIP backup parity.
- **Preserve Custom Font on Preset Apply** (`src/components/styles/PresetPanel.tsx`, `src/stores/useProjectStore.ts`): Added a "Keep current font" toggle (enabled by default) so visual style presets do not overwrite uploaded custom fonts.
- **Safe Font Deletion & Max Font Size Setting** (`src/stores/useProjectStore.ts`, `src/components/common/SettingsModal.tsx`): Deleting a custom font automatically restores fallback fonts on affected subtitles and word overrides; `maxFontUploadMB` is now configurable in Settings.

---

## v1.1.1 — Test Failure Repair

Repairs the three failing tests reported against v1.1.0. No features were removed, no tests were deleted or skipped, and no expected results were changed.

### Fixed: font validation accepted invalid files (`src/utils/validation.ts`)
- **Defect**: `validateFontFile()` read the 4-byte signature inside a `try/catch` whose `catch` was empty, so when `file.slice(0, 4).arrayBuffer()` threw (jsdom has no `Blob.arrayBuffer`) the font was returned as valid.
- **Fix**: The signature is now read through a shared helper. If it cannot be read, the font is **rejected** with a clear message. TTF (`00 01 00 00`, `true`), OTF (`OTTO`), WOFF (`wOFF`) and WOFF2 (`wOF2`) are accepted; TrueType Collections (`ttcf`) are rejected explicitly; the container must match the file extension (a WOFF file named `.ttf` is rejected). `.ttf` and `.otf` both accept either sfnt flavour. Extension, size and minimum-size checks are unchanged.

### Fixed: font registration crashed outside real browsers (`src/stores/useFontStore.ts`)
- **Defect**: `font.blob.arrayBuffer is not a function` in jsdom broke font upload (test 3) and backup (test 9).
- **Fix**: New shared helper `src/utils/blob.ts` (`readBlobAsArrayBuffer`, `readBlobAsText`, `readBlobHeader`) uses native `Blob` readers when present, falls back to `FileReader`, and throws `BlobReadError` if neither works. It is now used by font registration, project backup/import and the export engine.
- `registerFontInBrowser()` now returns an explicit status: `registered`, `unavailable` (no FontFace API in this runtime — nothing is registered and the font is **not** marked as loaded) or `failed`. In real browsers a decode or read failure is reported as an error and the font is not saved; it is never reported as a success.
- `uploadFonts()` consistently returns the uploaded records plus an error list; only truly registered fonts are added to `loadedFontIds`.

### Fixed: backup export/import for uploaded fonts (`src/features/project/projectBackup.ts`)
- Font bytes and JSON text are read through the shared helper; ZIP archives are loaded from an `ArrayBuffer`, and restored fonts are rebuilt with the correct font MIME type.

### Fixed: language switch lost to a startup race (`src/stores/useUIStore.ts`)
- **Defect**: the initial settings load from IndexedDB could finish *after* the user switched language and overwrite it with the stale stored value.
- **Fix**: `updateSettings()` updates state immediately, remembers the user's changes, and writes only the changed keys to IndexedDB through a serialized queue. `initSettings()` layers those changes on top of the loaded settings, so stored settings the user did not touch (such as theme) are still restored. Product branding and translations are unchanged.

### Test infrastructure
- `src/tests/setup.ts`: added a minimal Canvas 2D mock (only the members used by `VideoPreview` and `subtitleRenderer`) to silence jsdom's "Not implemented: getContext" noise. Application code is unchanged, so real Canvas rendering is unaffected; no native canvas dependency was added.
- `src/tests/ui.test.tsx`: persisted settings are reset before each test; asynchronous updates use `waitFor`.
- New regression tests: `blob.test.ts`, `fontValidation.test.ts`, `fontStore.test.ts`, `uiStore.test.ts` (malformed files, unsupported extensions, TTC, read failures, font upload/reload/backup, settings race).

---

## v1.1.0 — Engineering Audit & Repair

This changelog documents every defect identified during the comprehensive audit of Borno Studio and the exact fixes implemented in `borno-studio-fixed.zip`.

---

## 1. Video Export Engine & FFmpeg.wasm Worker Repairs

### Fixed Hardcoded FFmpeg Capabilities (`src/workers/export.worker.ts`)
- **Defect**: `export.worker.ts` previously returned hardcoded `hasH264: true, hasAac: true` in its `probe` response without inspecting actual FFmpeg encoders.
- **Fix**: Implemented `parseFFmpegCapabilities(encodersLog, filtersLog)` and real runtime probing via `ff.exec(['-hide_banner', '-encoders'])` and `ff.exec(['-hide_banner', '-filters'])`. Before transcoding or running `libass`, the worker verifies that `libx264`, `aac`, and (for `libass` mode) `ass`/`subtitles` are genuinely present in the loaded build.

### Fixed Offline / Termux FFmpeg.wasm Loading (`src/workers/export.worker.ts`, `package.json`, `vite.config.ts`, `scripts/setup-offline-ffmpeg.sh`)
- **Defect**: `export.worker.ts` previously loaded `@ffmpeg/core` exclusively from `https://unpkg.com/...`, causing offline and Termux exports to fail.
- **Fix**: Added `@ffmpeg/core` (`^0.12.6`) to `package.json`, excluded it from Vite `optimizeDeps`, and added `npm run setup:ffmpeg` (`scripts/setup-offline-ffmpeg.sh`) to copy `ffmpeg-core.js` and `ffmpeg-core.wasm` into `public/ffmpeg/`. The worker now tries local self-hosted `/ffmpeg/` first and falls back to CDN only when local assets are absent.

### Fixed Strict MP4 Enforcement — Eliminated Silent WebM Fallback (`src/services/export/exportEngine.ts`, `src/components/export/ExportModal.tsx`)
- **Defect**: When FFmpeg.wasm failed to transcode WebM to MP4, `exportEngine.ts` previously returned `stage: 'completed'` with a `.webm` file even though MP4 was requested.
- **Fix**: Added explicit `allowWebmFallback?: boolean` (default `false`). When MP4 (H.264 + AAC) is requested and neither FFmpeg.wasm nor native MP4 `MediaRecorder` can produce MP4, the exporter now fails cleanly with `stage: 'error'` and an actionable message instructing the user to run `npm run setup:ffmpeg` or explicitly opt into WebM fallback.

### Fixed Virtual FS & Android Memory Leaks (`src/workers/export.worker.ts`, `src/services/export/exportEngine.ts`)
- **Defect**:
  1. `burn-ass` wrote uploaded Bengali fonts to `/fonts/*` inside FFmpeg's virtual MEMFS and never deleted them.
  2. `recordCompositedVideo` never stopped `MediaStreamTrack`s on `canvasStream`/`combinedStream` and never released the 1080p Canvas GPU backing store on cleanup.
  3. `ArrayBuffer`s sent to the export worker were structured-cloned instead of transferred, doubling peak RAM on Android browsers.
- **Fix**:
  1. Wrapped worker temp-file cleanup (including all `/fonts/*` entries) in `finally` blocks.
  2. Stopped every `MediaStreamTrack`, cleared `chunks.length = 0`, and reset `canvas.width = 0; canvas.height = 0` on completion, error, and cancellation.
  3. Switched worker messaging to zero-copy Transferable `ArrayBuffer` lists (`worker.postMessage(payload, transferables)`).
  4. Added `estimateExportMemoryMB()` and Android mobile RAM warnings in `ExportModal.tsx` and `exportEngine.ts`.

### Improved Frame Sync & Initial/Final Frame Capture (`src/services/export/exportEngine.ts`)
- **Defect**: Recording started immediately on `loadedmetadata` without drawing frame `t=0`, risking black lead-in frames, and relied solely on `requestAnimationFrame`.
- **Fix**: Switched to `onloadeddata`, renders the initial `t=0` frame before `recorder.start()`, uses `video.requestVideoFrameCallback` when available (with `requestAnimationFrame` fallback) for exact `mediaTime` subtitle synchronization, and flushes the final frame on `video.onended`.

---

## 2. Bengali Typography & Font Manager Repairs

### Fixed Bengali Conjunct (যুক্তাক্ষর) Breaking under `letterSpacing` (`src/services/rendering/subtitleRenderer.ts`)
- **Defect**: Presets such as `Cinema White` (`letterSpacing: 1.5`) and `Cinema Gold` (`letterSpacing: 1.2`) set non-zero Canvas2D `ctx.letterSpacing`, which causes Chromium/HarfBuzz to disconnect Bengali matra and conjunct ligatures (যুক্তাক্ষর/কার/ফলা).
- **Fix**: Added `containsBengaliScript()` and `resolveSafeLetterSpacing()`, automatically clamping Canvas2D `letterSpacing` to `0px` whenever Bengali Unicode characters (`\u0980-\u09FF`) are present while preserving `letterSpacing` for Latin text.

### Hardened Custom Bengali FontFace Registration (`src/stores/useFontStore.ts`)
- **Defect**: Registering static `.ttf`/`.otf` Bengali fonts with `weight: '100 900'` can fail or fall back to system fonts on certain browsers when bold presets (`700`/`900`) are applied.
- **Fix**: `registerFontInBrowser` now gracefully falls back to registering explicit `400`, `700`, and `900` `FontFace` descriptors if range registration is rejected, and `ensureFontsLoaded` awaits both `400` and `700` weights before previewing or exporting.

---

## 3. Timeline, Preview & UI Bug Fixes

### Fixed React 18 StrictMode Double-Commit Bug in Timeline (`src/components/timeline/MultitrackTimeline.tsx`)
- **Defect**: `onUp` invoked Zustand `moveSubtitles` / `updateSubtitleTiming` inside a `setDrag((finalState) => ...)` updater callback. Under React 18 `<StrictMode>`, state updaters run twice, causing clips to move twice as far and pushing duplicate Undo history entries.
- **Fix**: Stored live drag coordinates in `latestDragRef`, cleared React drag state cleanly, and committed the Zustand mutation once outside the updater. Added `touch-none` (`touch-action: none`) to the ruler and clip drag/resize handles for reliable mobile touch dragging.

### Fixed 60fps React Re-Render Loop During Playback (`src/components/preview/VideoPreview.tsx`)
- **Defect**: `VideoPreview` had `currentTime` in the same `useEffect` dependency array that called `setCurrentTime(video.currentTime)` inside `requestAnimationFrame`, tearing down and restarting the effect 60 times per second.
- **Fix**: Decoupled the continuous playback RAF loop (drawing Canvas2D at full frame rate while throttling store `setCurrentTime` sync to ~20fps) from the paused redraw effect.

### Fixed Invalid Tailwind Spacing Classes & Missing Vite Types (`src/components/layout/TopToolbar.tsx`, `src/App.tsx`, `src/vite-env.d.ts`)
- **Defect**: `h-13` and `w-13` do not exist in Tailwind CSS v3's default scale, and `src/vite-env.d.ts` was missing.
- **Fix**: Replaced with `h-14` / `w-14` and added `src/vite-env.d.ts`.

---

## 4. Tests & Verification Notes

- Expanded `src/tests/bornoStudio.test.ts` to cover all 4 font formats (TTF/OTF/WOFF/WOFF2), IndexedDB font persistence, Bengali `letterSpacing` conjunct guard, real FFmpeg `-encoders`/`-filters` capability parsing, strict MP4 error handling, and mobile memory estimation.
- **Environment Limitation Disclosure**: This audit was performed in an offline sandbox VM with outbound internet access and `npm install` disabled. Static import resolution, JSON schema validation, zero-AI verification, FFmpeg test video validation, and ZIP archive integrity were executed and passed, while `npm install`, `npm run typecheck`, `npm test`, `npm run build`, and live 720p/1080p browser MP4 export must be executed in a Node.js / Termux environment with network access to install dependencies.
