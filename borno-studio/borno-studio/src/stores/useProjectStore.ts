import { create } from 'zustand';
import type {
  AnimationConfig,
  HistorySnapshot,
  ProjectRecord,
  ProjectSettings,
  SubtitleItem,
  SubtitleStyle,
  SubtitleTrack,
  VideoMetadata,
  WordStyleOverride,
} from '@/types';
import { db } from '@/services/database/db';
import { generateId } from '@/utils/id';
import { MIN_SUBTITLE_DURATION, roundTime, validateTimeRange } from '@/utils/time';

export const PROJECT_SCHEMA_VERSION = 1;
export const MAX_HISTORY_SIZE = 60;

export const DEFAULT_SUBTITLE_STYLE: SubtitleStyle = {
  fontFamily: 'Noto Sans Bengali',
  fontSize: 48,
  fontWeight: 700,
  italic: false,
  underline: false,
  textAlign: 'center',
  letterSpacing: 0,
  lineHeight: 1.35,
  textOpacity: 1,
  rotation: 0,

  textColor: '#ffffff',
  gradientEnabled: false,
  gradientStartColor: '#fde047',
  gradientEndColor: '#f97316',
  gradientDirection: 'horizontal',

  backgroundEnabled: true,
  backgroundColor: '#000000',
  backgroundOpacity: 0.6,
  paddingX: 18,
  paddingY: 10,
  borderRadius: 10,

  outlineEnabled: true,
  outlineColor: '#000000',
  outlineWidth: 3,

  shadowEnabled: true,
  shadowColor: 'rgba(0,0,0,0.75)',
  shadowBlur: 8,
  shadowOffsetX: 0,
  shadowOffsetY: 3,

  glowEnabled: false,
  glowColor: '#6366f1',
  glowBlur: 18,

  positionPreset: 'bottom',
  positionX: 50,
  positionY: 85,
};

export const DEFAULT_ANIMATION_CONFIG: AnimationConfig = {
  inType: 'fade-in',
  outType: 'fade-out',
  duration: 0.35,
  delay: 0,
  direction: 'up',
  intensity: 1,
};

export function createDefaultProject(name = 'নতুন প্রজেক্ট'): ProjectRecord {
  const now = Date.now();
  return {
    schemaVersion: PROJECT_SCHEMA_VERSION,
    id: generateId('proj'),
    name,
    createdAt: now,
    updatedAt: now,
    tracks: [
      {
        id: generateId('track'),
        name: 'সাবটাইটেল ১',
        visible: true,
        locked: false,
        order: 0,
      },
    ],
    subtitles: [],
    fontIds: [],
    settings: {
      aspectRatio: 'original',
      defaultFontFamily: 'Noto Sans Bengali',
      fps: 30,
    },
  };
}

function cloneSnapshot(project: ProjectRecord): HistorySnapshot {
  return {
    tracks: structuredClone(project.tracks),
    subtitles: structuredClone(project.subtitles),
    settings: structuredClone(project.settings),
  };
}

export type SaveStatus = 'saved' | 'saving' | 'unsaved';

interface ProjectState {
  project: ProjectRecord;
  projectsList: ProjectRecord[];
  selectedSubtitleIds: string[];
  clipboardSubtitles: SubtitleItem[];
  saveStatus: SaveStatus;
  videoMissing: boolean;
  videoUrl: string | null;

  // Undo / Redo stacks (minimum 50 actions, configured to 60)
  past: HistorySnapshot[];
  future: HistorySnapshot[];

  // Project lifecycle
  initProjects: () => Promise<void>;
  createNewProject: (name?: string) => Promise<ProjectRecord>;
  openProject: (projectId: string) => Promise<void>;
  saveProjectNow: () => Promise<void>;
  renameProject: (projectId: string, name: string) => Promise<void>;
  deleteProject: (projectId: string) => Promise<void>;
  duplicateProject: (projectId: string) => Promise<ProjectRecord | null>;
  loadImportedProject: (project: ProjectRecord) => Promise<void>;

  // Video asset management
  setProjectVideo: (blob: Blob, meta: VideoMetadata, thumbnailDataUrl?: string) => Promise<void>;
  removeProjectVideo: () => Promise<void>;
  revokeVideoUrl: () => void;

  // Project settings
  updateProjectSettings: (patch: Partial<ProjectSettings>) => void;
  addFontReference: (fontId: string) => void;

  // Track operations
  addTrack: (name?: string) => void;
  renameTrack: (trackId: string, name: string) => void;
  toggleTrackVisibility: (trackId: string) => void;
  toggleTrackLock: (trackId: string) => void;
  deleteTrack: (trackId: string) => void;

  // Subtitle CRUD & editing
  selectSubtitle: (id: string, multi?: boolean) => void;
  clearSelection: () => void;
  addSubtitle: (opts?: {
    text?: string;
    startTime?: number;
    endTime?: number;
    trackId?: string;
    style?: Partial<SubtitleStyle>;
    animation?: Partial<AnimationConfig>;
  }) => SubtitleItem;
  updateSubtitleText: (id: string, text: string) => void;
  updateSubtitleTiming: (id: string, startTime: number, endTime: number, maxDuration?: number) => void;
  moveSubtitles: (ids: string[], deltaTime: number, targetTrackId?: string, maxDuration?: number) => void;
  updateSubtitleStyle: (id: string, patch: Partial<SubtitleStyle>, presetId?: string) => void;
  applyStyleToSelected: (
    style: SubtitleStyle,
    animation?: Partial<AnimationConfig>,
    presetId?: string,
    preserveFont?: boolean
  ) => void;
  applyFontToAllSubtitles: (fontFamily: string, fontId?: string) => void;
  clearDeletedFontReferences: (
    deletedFontId: string,
    fallbackFamily?: string,
    fallbackFontId?: string
  ) => void;
  updateSubtitleAnimation: (id: string, patch: Partial<AnimationConfig>) => void;
  updateWordStyle: (subtitleId: string, wordIndex: number, patch: Partial<WordStyleOverride> | null) => void;
  deleteSubtitles: (ids: string[]) => void;
  duplicateSubtitles: (ids: string[]) => void;
  splitSubtitle: (id: string, splitTime: number) => void;
  mergeSubtitles: (firstId: string, secondId: string) => void;
  copySelectedSubtitles: () => void;
  pasteSubtitles: (atTime: number) => void;

  // Undo / Redo
  undo: () => void;
  redo: () => void;
  canUndo: () => boolean;
  canRedo: () => boolean;
}

export const useProjectStore = create<ProjectState>((set, get) => {
  const pushHistory = () => {
    const current = get().project;
    const snapshot = cloneSnapshot(current);
    set((s) => ({
      past: [...s.past.slice(-(MAX_HISTORY_SIZE - 1)), snapshot],
      future: [],
      saveStatus: 'unsaved',
    }));
  };

  const loadVideoUrlForProject = async (proj: ProjectRecord) => {
    get().revokeVideoUrl();
    if (!proj.videoId) {
      set({ videoUrl: null, videoMissing: Boolean(proj.videoMeta) });
      return;
    }
    try {
      const record = await db.videos.get(proj.videoId);
      if (record && record.blob) {
        const url = URL.createObjectURL(record.blob);
        set({ videoUrl: url, videoMissing: false });
      } else {
        set({ videoUrl: null, videoMissing: true });
      }
    } catch {
      set({ videoUrl: null, videoMissing: Boolean(proj.videoMeta) });
    }
  };

  return {
    project: createDefaultProject(),
    projectsList: [],
    selectedSubtitleIds: [],
    clipboardSubtitles: [],
    saveStatus: 'saved',
    videoMissing: false,
    videoUrl: null,
    past: [],
    future: [],

    revokeVideoUrl: () => {
      const prev = get().videoUrl;
      if (prev && typeof URL !== 'undefined' && typeof URL.revokeObjectURL === 'function') {
        URL.revokeObjectURL(prev);
      }
      set({ videoUrl: null });
    },

    initProjects: async () => {
      try {
        const list = await db.projects.orderBy('updatedAt').reverse().toArray();
        if (list.length > 0) {
          const latest = list[0];
          set({
            project: latest,
            projectsList: list,
            selectedSubtitleIds: latest.subtitles[0] ? [latest.subtitles[0].id] : [],
            past: [],
            future: [],
            saveStatus: 'saved',
          });
          await loadVideoUrlForProject(latest);
        } else {
          const fresh = createDefaultProject();
          await db.projects.put(fresh);
          set({
            project: fresh,
            projectsList: [fresh],
            selectedSubtitleIds: [],
            past: [],
            future: [],
            saveStatus: 'saved',
          });
        }
      } catch {
        const fresh = createDefaultProject();
        set({ project: fresh, projectsList: [fresh], saveStatus: 'unsaved' });
      }
    },

    createNewProject: async (name) => {
      const fresh = createDefaultProject(name || `প্রজেক্ট ${get().projectsList.length + 1}`);
      get().revokeVideoUrl();
      try {
        await db.projects.put(fresh);
        const list = await db.projects.orderBy('updatedAt').reverse().toArray();
        set({
          project: fresh,
          projectsList: list,
          selectedSubtitleIds: [],
          past: [],
          future: [],
          saveStatus: 'saved',
          videoMissing: false,
        });
      } catch {
        set((s) => ({
          project: fresh,
          projectsList: [fresh, ...s.projectsList],
          selectedSubtitleIds: [],
          past: [],
          future: [],
          saveStatus: 'unsaved',
          videoMissing: false,
        }));
      }
      return fresh;
    },

    openProject: async (projectId) => {
      try {
        const found = await db.projects.get(projectId);
        if (!found) return;
        set({
          project: found,
          selectedSubtitleIds: found.subtitles[0] ? [found.subtitles[0].id] : [],
          past: [],
          future: [],
          saveStatus: 'saved',
        });
        await loadVideoUrlForProject(found);
      } catch {
        // Ignore if storage unavailable
      }
    },

    saveProjectNow: async () => {
      const current = get().project;
      const updated: ProjectRecord = { ...current, updatedAt: Date.now() };
      set({ saveStatus: 'saving', project: updated });
      try {
        await db.projects.put(updated);
        const list = await db.projects.orderBy('updatedAt').reverse().toArray();
        set({ projectsList: list, saveStatus: 'saved' });
      } catch {
        set({ saveStatus: 'unsaved' });
      }
    },

    renameProject: async (projectId, name) => {
      const trimmed = name.trim();
      if (!trimmed) return;
      const current = get().project;
      if (current.id === projectId) {
        const updated = { ...current, name: trimmed, updatedAt: Date.now() };
        set({ project: updated });
        try {
          await db.projects.put(updated);
          const list = await db.projects.orderBy('updatedAt').reverse().toArray();
          set({ projectsList: list, saveStatus: 'saved' });
        } catch {
          set({ saveStatus: 'unsaved' });
        }
      } else {
        try {
          const target = await db.projects.get(projectId);
          if (target) {
            await db.projects.put({ ...target, name: trimmed, updatedAt: Date.now() });
            const list = await db.projects.orderBy('updatedAt').reverse().toArray();
            set({ projectsList: list });
          }
        } catch {
          // Ignore
        }
      }
    },

    deleteProject: async (projectId) => {
      try {
        const target = await db.projects.get(projectId);
        if (target?.videoId) {
          // Check if any other project references this videoId
          const all = await db.projects.toArray();
          const shared = all.some((p) => p.id !== projectId && p.videoId === target.videoId);
          if (!shared) {
            await db.videos.delete(target.videoId);
          }
        }
        await db.projects.delete(projectId);
        const list = await db.projects.orderBy('updatedAt').reverse().toArray();
        if (get().project.id === projectId) {
          if (list.length > 0) {
            set({ project: list[0], projectsList: list, past: [], future: [], selectedSubtitleIds: [] });
            await loadVideoUrlForProject(list[0]);
          } else {
            await get().createNewProject();
          }
        } else {
          set({ projectsList: list });
        }
      } catch {
        // Ignore
      }
    },

    duplicateProject: async (projectId) => {
      try {
        const source = await db.projects.get(projectId);
        if (!source) return null;
        const now = Date.now();
        const copy: ProjectRecord = {
          ...structuredClone(source),
          id: generateId('proj'),
          name: `${source.name} (কপি)`,
          createdAt: now,
          updatedAt: now,
        };
        await db.projects.put(copy);
        const list = await db.projects.orderBy('updatedAt').reverse().toArray();
        set({ projectsList: list });
        return copy;
      } catch {
        return null;
      }
    },

    loadImportedProject: async (imported) => {
      get().revokeVideoUrl();
      const now = Date.now();
      const record: ProjectRecord = {
        ...imported,
        id: generateId('proj'),
        createdAt: now,
        updatedAt: now,
      };
      try {
        await db.projects.put(record);
        const list = await db.projects.orderBy('updatedAt').reverse().toArray();
        set({
          project: record,
          projectsList: list,
          selectedSubtitleIds: record.subtitles[0] ? [record.subtitles[0].id] : [],
          past: [],
          future: [],
          saveStatus: 'saved',
          videoMissing: Boolean(record.videoMeta && !record.videoId),
        });
        await loadVideoUrlForProject(record);
      } catch {
        set({
          project: record,
          selectedSubtitleIds: record.subtitles[0] ? [record.subtitles[0].id] : [],
          past: [],
          future: [],
          saveStatus: 'unsaved',
          videoMissing: Boolean(record.videoMeta && !record.videoId),
        });
      }
    },

    setProjectVideo: async (blob, meta, thumbnailDataUrl) => {
      get().revokeVideoUrl();
      const url = URL.createObjectURL(blob);
      try {
        await db.videos.put({
          ...meta,
          blob,
          createdAt: Date.now(),
        });
      } catch {
        // Continue with in-memory ObjectURL if IndexedDB quota is exceeded
      }
      set((s) => ({
        videoUrl: url,
        videoMissing: false,
        saveStatus: 'unsaved',
        project: {
          ...s.project,
          videoId: meta.id,
          videoMeta: meta,
          thumbnailDataUrl: thumbnailDataUrl ?? s.project.thumbnailDataUrl,
          updatedAt: Date.now(),
        },
      }));
      await get().saveProjectNow();
    },

    removeProjectVideo: async () => {
      const currentVideoId = get().project.videoId;
      get().revokeVideoUrl();
      set((s) => ({
        videoMissing: false,
        saveStatus: 'unsaved',
        project: {
          ...s.project,
          videoId: undefined,
          videoMeta: undefined,
          thumbnailDataUrl: undefined,
          updatedAt: Date.now(),
        },
      }));
      if (currentVideoId) {
        try {
          const all = await db.projects.toArray();
          const shared = all.some((p) => p.id !== get().project.id && p.videoId === currentVideoId);
          if (!shared) await db.videos.delete(currentVideoId);
        } catch {
          // Ignore
        }
      }
      await get().saveProjectNow();
    },

    updateProjectSettings: (patch) => {
      pushHistory();
      set((s) => ({
        project: {
          ...s.project,
          settings: { ...s.project.settings, ...patch },
          updatedAt: Date.now(),
        },
      }));
    },

    addFontReference: (fontId) => {
      set((s) => {
        if (s.project.fontIds.includes(fontId)) return s;
        return {
          saveStatus: 'unsaved',
          project: {
            ...s.project,
            fontIds: [...s.project.fontIds, fontId],
            updatedAt: Date.now(),
          },
        };
      });
    },

    addTrack: (name) => {
      pushHistory();
      set((s) => {
        const nextOrder = s.project.tracks.length;
        const newTrack: SubtitleTrack = {
          id: generateId('track'),
          name: name || `সাবটাইটেল ${nextOrder + 1}`,
          visible: true,
          locked: false,
          order: nextOrder,
        };
        return {
          project: {
            ...s.project,
            tracks: [...s.project.tracks, newTrack],
            updatedAt: Date.now(),
          },
        };
      });
    },

    renameTrack: (trackId, name) => {
      const trimmed = name.trim();
      if (!trimmed) return;
      pushHistory();
      set((s) => ({
        project: {
          ...s.project,
          tracks: s.project.tracks.map((tr) => (tr.id === trackId ? { ...tr, name: trimmed } : tr)),
          updatedAt: Date.now(),
        },
      }));
    },

    toggleTrackVisibility: (trackId) => {
      pushHistory();
      set((s) => ({
        project: {
          ...s.project,
          tracks: s.project.tracks.map((tr) =>
            tr.id === trackId ? { ...tr, visible: !tr.visible } : tr
          ),
          updatedAt: Date.now(),
        },
      }));
    },

    toggleTrackLock: (trackId) => {
      pushHistory();
      set((s) => ({
        project: {
          ...s.project,
          tracks: s.project.tracks.map((tr) =>
            tr.id === trackId ? { ...tr, locked: !tr.locked } : tr
          ),
          updatedAt: Date.now(),
        },
      }));
    },

    deleteTrack: (trackId) => {
      const { tracks } = get().project;
      if (tracks.length <= 1) return;
      pushHistory();
      set((s) => ({
        selectedSubtitleIds: s.selectedSubtitleIds.filter((sid) => {
          const sub = s.project.subtitles.find((item) => item.id === sid);
          return sub && sub.trackId !== trackId;
        }),
        project: {
          ...s.project,
          tracks: s.project.tracks
            .filter((tr) => tr.id !== trackId)
            .map((tr, idx) => ({ ...tr, order: idx })),
          subtitles: s.project.subtitles.filter((sub) => sub.trackId !== trackId),
          updatedAt: Date.now(),
        },
      }));
    },

    selectSubtitle: (id, multi = false) => {
      set((s) => {
        if (!multi) return { selectedSubtitleIds: [id] };
        const exists = s.selectedSubtitleIds.includes(id);
        return {
          selectedSubtitleIds: exists
            ? s.selectedSubtitleIds.filter((x) => x !== id)
            : [...s.selectedSubtitleIds, id],
        };
      });
    },

    clearSelection: () => set({ selectedSubtitleIds: [] }),

    addSubtitle: (opts = {}) => {
      pushHistory();
      const { project } = get();
      const unlockedTrack =
        project.tracks.find((tr) => tr.id === opts.trackId && !tr.locked) ||
        project.tracks.find((tr) => !tr.locked) ||
        project.tracks[0];

      const start = roundTime(Math.max(0, opts.startTime ?? 0));
      const end = roundTime(Math.max(start + MIN_SUBTITLE_DURATION, opts.endTime ?? start + 2.5));

      const newItem: SubtitleItem = {
        id: generateId('sub'),
        trackId: unlockedTrack.id,
        text: opts.text ?? 'নতুন বাংলা সাবটাইটেল',
        startTime: start,
        endTime: end,
        style: {
          ...DEFAULT_SUBTITLE_STYLE,
          fontFamily: project.settings.defaultFontFamily || DEFAULT_SUBTITLE_STYLE.fontFamily,
          fontId: project.settings.defaultFontId,
          ...opts.style,
        },
        animation: {
          ...DEFAULT_ANIMATION_CONFIG,
          ...opts.animation,
        },
        wordStyles: [],
      };

      set((s) => ({
        selectedSubtitleIds: [newItem.id],
        project: {
          ...s.project,
          subtitles: [...s.project.subtitles, newItem].sort((a, b) => a.startTime - b.startTime),
          updatedAt: Date.now(),
        },
      }));

      return newItem;
    },

    updateSubtitleText: (id, text) => {
      const sub = get().project.subtitles.find((x) => x.id === id);
      if (!sub || sub.text === text) return;
      const track = get().project.tracks.find((tr) => tr.id === sub.trackId);
      if (track?.locked) return;
      pushHistory();
      set((s) => ({
        project: {
          ...s.project,
          subtitles: s.project.subtitles.map((item) =>
            item.id === id ? { ...item, text } : item
          ),
          updatedAt: Date.now(),
        },
      }));
    },

    updateSubtitleTiming: (id, startTime, endTime, maxDuration) => {
      const sub = get().project.subtitles.find((x) => x.id === id);
      if (!sub) return;
      const track = get().project.tracks.find((tr) => tr.id === sub.trackId);
      if (track?.locked) return;
      const validated = validateTimeRange(startTime, endTime, maxDuration);
      if (sub.startTime === validated.startTime && sub.endTime === validated.endTime) return;
      pushHistory();
      set((s) => ({
        project: {
          ...s.project,
          subtitles: s.project.subtitles
            .map((item) =>
              item.id === id
                ? { ...item, startTime: validated.startTime, endTime: validated.endTime }
                : item
            )
            .sort((a, b) => a.startTime - b.startTime),
          updatedAt: Date.now(),
        },
      }));
    },

    moveSubtitles: (ids, deltaTime, targetTrackId, maxDuration) => {
      if (ids.length === 0) return;
      const { project } = get();
      const lockedTrackIds = new Set(project.tracks.filter((tr) => tr.locked).map((tr) => tr.id));
      const movableIds = ids.filter((id) => {
        const item = project.subtitles.find((s) => s.id === id);
        return item && !lockedTrackIds.has(item.trackId);
      });
      if (movableIds.length === 0) return;

      pushHistory();
      const idSet = new Set(movableIds);
      set((s) => ({
        project: {
          ...s.project,
          subtitles: s.project.subtitles
            .map((item) => {
              if (!idSet.has(item.id)) return item;
              const duration = item.endTime - item.startTime;
              let nextStart = roundTime(Math.max(0, item.startTime + deltaTime));
              if (maxDuration && nextStart + duration > maxDuration) {
                nextStart = roundTime(Math.max(0, maxDuration - duration));
              }
              const nextEnd = roundTime(nextStart + Math.max(MIN_SUBTITLE_DURATION, duration));
              const nextTrackId =
                targetTrackId && !lockedTrackIds.has(targetTrackId) ? targetTrackId : item.trackId;
              return { ...item, startTime: nextStart, endTime: nextEnd, trackId: nextTrackId };
            })
            .sort((a, b) => a.startTime - b.startTime),
          updatedAt: Date.now(),
        },
      }));
    },

    updateSubtitleStyle: (id, patch, presetId) => {
      const sub = get().project.subtitles.find((x) => x.id === id);
      if (!sub) return;
      const track = get().project.tracks.find((tr) => tr.id === sub.trackId);
      if (track?.locked) return;
      pushHistory();
      set((s) => ({
        project: {
          ...s.project,
          subtitles: s.project.subtitles.map((item) =>
            item.id === id
              ? {
                  ...item,
                  presetId: presetId !== undefined ? presetId : item.presetId,
                  style: { ...item.style, ...patch },
                }
              : item
          ),
          updatedAt: Date.now(),
        },
      }));
    },

    applyStyleToSelected: (style, animation, presetId, preserveFont = false) => {
      const ids = get().selectedSubtitleIds;
      if (ids.length === 0) return;
      const idSet = new Set(ids);
      const lockedTrackIds = new Set(get().project.tracks.filter((tr) => tr.locked).map((tr) => tr.id));
      pushHistory();
      set((s) => ({
        project: {
          ...s.project,
          subtitles: s.project.subtitles.map((item) => {
            if (!idSet.has(item.id) || lockedTrackIds.has(item.trackId)) return item;
            return {
              ...item,
              presetId,
              style: {
                ...style,
                fontFamily: preserveFont
                  ? item.style.fontFamily
                  : style.fontFamily || item.style.fontFamily,
                fontId: preserveFont ? item.style.fontId : style.fontId,
              },
              animation: animation ? { ...item.animation, ...animation } : item.animation,
            };
          }),
          updatedAt: Date.now(),
        },
      }));
    },

    applyFontToAllSubtitles: (fontFamily, fontId) => {
      const { project } = get();
      const lockedTrackIds = new Set(project.tracks.filter((tr) => tr.locked).map((tr) => tr.id));
      pushHistory();
      set((s) => {
        const nextFontIds =
          fontId && !s.project.fontIds.includes(fontId)
            ? [...s.project.fontIds, fontId]
            : s.project.fontIds;
        return {
          project: {
            ...s.project,
            fontIds: nextFontIds,
            settings: {
              ...s.project.settings,
              defaultFontFamily: fontFamily,
              defaultFontId: fontId,
            },
            subtitles: s.project.subtitles.map((item) => {
              if (lockedTrackIds.has(item.trackId)) return item;
              return {
                ...item,
                style: {
                  ...item.style,
                  fontFamily,
                  fontId,
                },
              };
            }),
            updatedAt: Date.now(),
          },
        };
      });
    },

    clearDeletedFontReferences: (
      deletedFontId,
      fallbackFamily = DEFAULT_SUBTITLE_STYLE.fontFamily,
      fallbackFontId
    ) => {
      set((s) => {
        const isDefaultDeleted = s.project.settings.defaultFontId === deletedFontId;
        const hasSubUsing = s.project.subtitles.some(
          (item) =>
            item.style.fontId === deletedFontId ||
            item.wordStyles.some((w) => w.fontId === deletedFontId)
        );
        const hasRef = s.project.fontIds.includes(deletedFontId);
        if (!isDefaultDeleted && !hasSubUsing && !hasRef) return s;

        return {
          saveStatus: 'unsaved',
          project: {
            ...s.project,
            fontIds: s.project.fontIds.filter((id) => id !== deletedFontId),
            settings: isDefaultDeleted
              ? {
                  ...s.project.settings,
                  defaultFontFamily: fallbackFamily,
                  defaultFontId: fallbackFontId,
                }
              : s.project.settings,
            subtitles: s.project.subtitles.map((item) => {
              const nextStyle =
                item.style.fontId === deletedFontId
                  ? { ...item.style, fontFamily: fallbackFamily, fontId: fallbackFontId }
                  : item.style;
              const nextWordStyles = item.wordStyles.map((w) =>
                w.fontId === deletedFontId
                  ? { ...w, fontFamily: undefined, fontId: undefined }
                  : w
              );
              return { ...item, style: nextStyle, wordStyles: nextWordStyles };
            }),
            updatedAt: Date.now(),
          },
        };
      });
    },

    updateSubtitleAnimation: (id, patch) => {
      const sub = get().project.subtitles.find((x) => x.id === id);
      if (!sub) return;
      const track = get().project.tracks.find((tr) => tr.id === sub.trackId);
      if (track?.locked) return;
      pushHistory();
      set((s) => ({
        project: {
          ...s.project,
          subtitles: s.project.subtitles.map((item) =>
            item.id === id ? { ...item, animation: { ...item.animation, ...patch } } : item
          ),
          updatedAt: Date.now(),
        },
      }));
    },

    updateWordStyle: (subtitleId, wordIndex, patch) => {
      const sub = get().project.subtitles.find((x) => x.id === subtitleId);
      if (!sub) return;
      pushHistory();
      set((s) => ({
        project: {
          ...s.project,
          subtitles: s.project.subtitles.map((item) => {
            if (item.id !== subtitleId) return item;
            const others = item.wordStyles.filter((w) => w.wordIndex !== wordIndex);
            if (patch === null) {
              return { ...item, wordStyles: others };
            }
            const existing = item.wordStyles.find((w) => w.wordIndex === wordIndex);
            const merged: WordStyleOverride = {
              wordIndex,
              ...existing,
              ...patch,
            };
            return { ...item, wordStyles: [...others, merged].sort((a, b) => a.wordIndex - b.wordIndex) };
          }),
          updatedAt: Date.now(),
        },
      }));
    },

    deleteSubtitles: (ids) => {
      if (ids.length === 0) return;
      const lockedTrackIds = new Set(get().project.tracks.filter((tr) => tr.locked).map((tr) => tr.id));
      const idSet = new Set(ids);
      pushHistory();
      set((s) => ({
        selectedSubtitleIds: s.selectedSubtitleIds.filter((id) => !idSet.has(id)),
        project: {
          ...s.project,
          subtitles: s.project.subtitles.filter(
            (item) => !(idSet.has(item.id) && !lockedTrackIds.has(item.trackId))
          ),
          updatedAt: Date.now(),
        },
      }));
    },

    duplicateSubtitles: (ids) => {
      if (ids.length === 0) return;
      const targets = get().project.subtitles.filter((item) => ids.includes(item.id));
      if (targets.length === 0) return;
      pushHistory();
      const clones: SubtitleItem[] = targets.map((item) => {
        const dur = item.endTime - item.startTime;
        return {
          ...structuredClone(item),
          id: generateId('sub'),
          startTime: roundTime(item.endTime + 0.1),
          endTime: roundTime(item.endTime + 0.1 + dur),
        };
      });
      set((s) => ({
        selectedSubtitleIds: clones.map((c) => c.id),
        project: {
          ...s.project,
          subtitles: [...s.project.subtitles, ...clones].sort((a, b) => a.startTime - b.startTime),
          updatedAt: Date.now(),
        },
      }));
    },

    splitSubtitle: (id, splitTime) => {
      const sub = get().project.subtitles.find((item) => item.id === id);
      if (!sub) return;
      const track = get().project.tracks.find((tr) => tr.id === sub.trackId);
      if (track?.locked) return;

      const t = roundTime(splitTime);
      const effectiveSplit =
        t > sub.startTime + MIN_SUBTITLE_DURATION && t < sub.endTime - MIN_SUBTITLE_DURATION
          ? t
          : roundTime((sub.startTime + sub.endTime) / 2);

      if (effectiveSplit - sub.startTime < MIN_SUBTITLE_DURATION || sub.endTime - effectiveSplit < MIN_SUBTITLE_DURATION) {
        return;
      }

      pushHistory();
      const words = sub.text.trim().split(/\s+/);
      const midWord = Math.ceil(words.length / 2);
      const firstText = words.length > 1 ? words.slice(0, midWord).join(' ') : sub.text;
      const secondText = words.length > 1 ? words.slice(midWord).join(' ') : sub.text;

      const secondPart: SubtitleItem = {
        ...structuredClone(sub),
        id: generateId('sub'),
        text: secondText,
        startTime: effectiveSplit,
        endTime: sub.endTime,
        wordStyles: [],
      };

      set((s) => ({
        selectedSubtitleIds: [secondPart.id],
        project: {
          ...s.project,
          subtitles: [
            ...s.project.subtitles.map((item) =>
              item.id === id
                ? { ...item, text: firstText, endTime: effectiveSplit, wordStyles: [] }
                : item
            ),
            secondPart,
          ].sort((a, b) => a.startTime - b.startTime),
          updatedAt: Date.now(),
        },
      }));
    },

    mergeSubtitles: (firstId, secondId) => {
      const subs = get().project.subtitles;
      const first = subs.find((s) => s.id === firstId);
      const second = subs.find((s) => s.id === secondId);
      if (!first || !second || first.id === second.id) return;
      pushHistory();
      const ordered = first.startTime <= second.startTime ? [first, second] : [second, first];
      const merged: SubtitleItem = {
        ...structuredClone(ordered[0]),
        text: `${ordered[0].text.trim()} ${ordered[1].text.trim()}`.trim(),
        startTime: Math.min(ordered[0].startTime, ordered[1].startTime),
        endTime: Math.max(ordered[0].endTime, ordered[1].endTime),
        wordStyles: [],
      };
      set((s) => ({
        selectedSubtitleIds: [merged.id],
        project: {
          ...s.project,
          subtitles: s.project.subtitles
            .filter((item) => item.id !== ordered[1].id)
            .map((item) => (item.id === ordered[0].id ? merged : item))
            .sort((a, b) => a.startTime - b.startTime),
          updatedAt: Date.now(),
        },
      }));
    },

    copySelectedSubtitles: () => {
      const ids = new Set(get().selectedSubtitleIds);
      const selected = get().project.subtitles.filter((s) => ids.has(s.id));
      if (selected.length > 0) {
        set({ clipboardSubtitles: structuredClone(selected) });
      }
    },

    pasteSubtitles: (atTime) => {
      const clipboard = get().clipboardSubtitles;
      if (clipboard.length === 0) return;
      pushHistory();
      const minStart = Math.min(...clipboard.map((c) => c.startTime));
      const offset = roundTime(Math.max(0, atTime) - minStart);
      const pasted = clipboard.map((item) => ({
        ...structuredClone(item),
        id: generateId('sub'),
        startTime: roundTime(Math.max(0, item.startTime + offset)),
        endTime: roundTime(Math.max(MIN_SUBTITLE_DURATION, item.endTime + offset)),
      }));
      set((s) => ({
        selectedSubtitleIds: pasted.map((p) => p.id),
        project: {
          ...s.project,
          subtitles: [...s.project.subtitles, ...pasted].sort((a, b) => a.startTime - b.startTime),
          updatedAt: Date.now(),
        },
      }));
    },

    undo: () => {
      const { past, project } = get();
      if (past.length === 0) return;
      const previous = past[past.length - 1];
      const currentSnap = cloneSnapshot(project);
      set((s) => ({
        past: s.past.slice(0, -1),
        future: [currentSnap, ...s.future].slice(0, MAX_HISTORY_SIZE),
        saveStatus: 'unsaved',
        project: {
          ...s.project,
          tracks: previous.tracks,
          subtitles: previous.subtitles,
          settings: previous.settings,
          updatedAt: Date.now(),
        },
      }));
    },

    redo: () => {
      const { future, project } = get();
      if (future.length === 0) return;
      const next = future[0];
      const currentSnap = cloneSnapshot(project);
      set((s) => ({
        past: [...s.past.slice(-(MAX_HISTORY_SIZE - 1)), currentSnap],
        future: s.future.slice(1),
        saveStatus: 'unsaved',
        project: {
          ...s.project,
          tracks: next.tracks,
          subtitles: next.subtitles,
          settings: next.settings,
          updatedAt: Date.now(),
        },
      }));
    },

    canUndo: () => get().past.length > 0,
    canRedo: () => get().future.length > 0,
  };
});
