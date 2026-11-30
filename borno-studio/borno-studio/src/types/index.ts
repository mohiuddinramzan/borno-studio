export type AspectRatioOption = 'original' | '9:16' | '16:9' | '1:1' | '4:5';

export type TextAlign = 'left' | 'center' | 'right';
export type VerticalPreset = 'top' | 'center' | 'bottom' | 'custom';
export type GradientDirection = 'horizontal' | 'vertical' | 'diagonal';

export type AnimationType =
  | 'none'
  | 'fade-in'
  | 'fade-out'
  | 'pop-up'
  | 'bounce'
  | 'slide-up'
  | 'slide-down'
  | 'zoom-in'
  | 'typewriter'
  | 'word-by-word'
  | 'letter-by-letter'
  | 'highlight-sweep'
  | 'shake';

export type AnimationDirection = 'up' | 'down' | 'left' | 'right';

export interface AnimationConfig {
  inType: AnimationType;
  outType: AnimationType;
  duration: number; // seconds
  delay: number; // seconds
  direction: AnimationDirection;
  intensity: number; // 0.1 to 2.0
}

export interface WordStyleOverride {
  wordIndex: number;
  color?: string;
  fontSizeScale?: number; // e.g., 1.2 for 120%
  fontFamily?: string;
  fontId?: string;
  highlightColor?: string;
  bold?: boolean;
  italic?: boolean;
  underline?: boolean;
}

export interface SubtitleStyle {
  fontFamily: string;
  fontId?: string;
  fontSize: number; // px relative to 1080p height reference
  fontWeight: number; // 300..900
  italic: boolean;
  underline: boolean;
  textAlign: TextAlign;
  letterSpacing: number; // px (guarded to 0 for Bengali script to preserve conjuncts)
  lineHeight: number; // multiplier e.g. 1.35
  textOpacity: number; // 0..1
  rotation: number; // degrees -45..45

  // Colors
  textColor: string;
  gradientEnabled: boolean;
  gradientStartColor: string;
  gradientEndColor: string;
  gradientDirection: GradientDirection;

  // Background box
  backgroundEnabled: boolean;
  backgroundColor: string;
  backgroundOpacity: number; // 0..1
  paddingX: number;
  paddingY: number;
  borderRadius: number;

  // Outline / Stroke
  outlineEnabled: boolean;
  outlineColor: string;
  outlineWidth: number;

  // Shadow
  shadowEnabled: boolean;
  shadowColor: string;
  shadowBlur: number;
  shadowOffsetX: number;
  shadowOffsetY: number;

  // Glow
  glowEnabled: boolean;
  glowColor: string;
  glowBlur: number;

  // Position (normalized 0..100 percentage of video frame)
  positionPreset: VerticalPreset;
  positionX: number; // 0..100, 50 is center
  positionY: number; // 0..100, 85 is bottom
}

export interface SubtitleItem {
  id: string;
  trackId: string;
  text: string;
  startTime: number; // seconds
  endTime: number; // seconds
  style: SubtitleStyle;
  presetId?: string;
  animation: AnimationConfig;
  wordStyles: WordStyleOverride[];
}

export interface SubtitleTrack {
  id: string;
  name: string;
  visible: boolean;
  locked: boolean;
  order: number;
}

export interface VideoMetadata {
  id: string;
  fileName: string;
  mimeType: string;
  fileSize: number;
  duration: number;
  width: number;
  height: number;
  aspectRatio: number;
}

export interface VideoAssetRecord extends VideoMetadata {
  blob: Blob;
  createdAt: number;
}

export type FontFormat = 'ttf' | 'otf' | 'woff' | 'woff2';

export interface FontRecord {
  id: string;
  familyName: string;
  displayName: string;
  fileName: string;
  format: FontFormat;
  fileSize: number;
  blob: Blob;
  isDefault: boolean;
  createdAt: number;
}

export type PresetCategory =
  | 'classic'
  | 'viral'
  | 'cinematic'
  | 'cartoon'
  | 'islamic'
  | 'gaming'
  | 'special'
  | 'custom';

export interface SubtitlePreset {
  id: string;
  name: string;
  nameBn: string;
  category: PresetCategory;
  isBuiltIn: boolean;
  style: SubtitleStyle;
  animation?: Partial<AnimationConfig>;
}

export interface ProjectSettings {
  aspectRatio: AspectRatioOption;
  defaultFontFamily: string;
  defaultFontId?: string;
  fps: 24 | 30 | 60;
}

export interface ProjectRecord {
  schemaVersion: number;
  id: string;
  name: string;
  createdAt: number;
  updatedAt: number;
  thumbnailDataUrl?: string;
  videoId?: string;
  videoMeta?: VideoMetadata;
  tracks: SubtitleTrack[];
  subtitles: SubtitleItem[];
  fontIds: string[];
  settings: ProjectSettings;
}

export interface ProjectExportJSON {
  schemaVersion: number;
  app: 'Borno Studio';
  exportedAt: string;
  project: Omit<ProjectRecord, 'videoId'> & { videoMeta?: VideoMetadata };
  referencedFonts: Array<{
    id: string;
    familyName: string;
    displayName: string;
    fileName: string;
    format: FontFormat;
  }>;
}

export type ExportResolution = 'original' | '720p' | '1080p';
export type ExportQuality = 'high' | 'medium' | 'fast';
export type ExportStrategy = 'auto' | 'canvas-ffmpeg' | 'ffmpeg-libass' | 'canvas-native';

export interface ExportConfig {
  resolution: ExportResolution;
  fps: 24 | 30 | 60;
  quality: ExportQuality;
  includeAudio: boolean;
  includeSubtitles: boolean;
  strategy: ExportStrategy;
  /** Must be explicitly opted in; when false (default), MP4 requests will error rather than silently returning WebM. */
  allowWebmFallback?: boolean;
}

export interface FFmpegCapabilityReport {
  available: boolean;
  source: 'local' | 'cdn' | 'unavailable';
  hasH264: boolean;
  hasAac: boolean;
  hasAss: boolean;
  error?: string;
}

export type ExportStage =
  | 'idle'
  | 'validating'
  | 'loading-fonts'
  | 'preparing'
  | 'initializing-engine'
  | 'rendering'
  | 'encoding'
  | 'finalizing'
  | 'completed'
  | 'cancelled'
  | 'error';

export interface ExportProgress {
  stage: ExportStage;
  percent: number; // 0..100
  message: string;
  engineUsed?: string;
  warnings: string[];
  error?: string;
  outputUrl?: string;
  outputFileName?: string;
  outputMimeType?: string;
  outputSize?: number;
}

export interface AppSettings {
  id: 'app-settings';
  theme: 'dark' | 'light';
  language: 'bn' | 'en';
  maxVideoUploadMB: number;
  maxFontUploadMB: number;
  autosaveEnabled: boolean;
  autosaveIntervalMs: number;
  snapEnabled: boolean;
}

export interface HistorySnapshot {
  tracks: SubtitleTrack[];
  subtitles: SubtitleItem[];
  settings: ProjectSettings;
}

export type SidebarTab = 'media' | 'subtitles' | 'fonts' | 'templates' | 'projects';
export type InspectorTab = 'text' | 'style' | 'effects' | 'animation' | 'position' | 'words';
export type MobileSheet = 'none' | 'media' | 'subtitles' | 'fonts' | 'templates' | 'inspector' | 'projects';

export interface ToastMessage {
  id: string;
  type: 'info' | 'success' | 'warning' | 'error';
  message: string;
}
