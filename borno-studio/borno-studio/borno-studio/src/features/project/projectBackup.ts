import JSZip from 'jszip';
import type { FontFormat, FontRecord, ProjectExportJSON, ProjectRecord } from '@/types';
import { PROJECT_SCHEMA_VERSION } from '@/stores/useProjectStore';
import { generateId } from '@/utils/id';
import { getFileExtension, validateProjectImportJSON } from '@/utils/validation';
import { readBlobAsArrayBuffer, readBlobAsText } from '@/utils/blob';

function fontMimeForFormat(format: string | undefined): string {
  switch (format) {
    case 'otf':
      return 'font/otf';
    case 'woff':
      return 'font/woff';
    case 'woff2':
      return 'font/woff2';
    default:
      return 'font/ttf';
  }
}

export function buildProjectExportJSON(
  project: ProjectRecord,
  allFonts: FontRecord[]
): ProjectExportJSON {
  const usedFontIds = new Set<string>([
    ...project.fontIds,
    ...(project.settings.defaultFontId ? [project.settings.defaultFontId] : []),
    ...project.subtitles.map((s) => s.style.fontId).filter((x): x is string => Boolean(x)),
    ...project.subtitles.flatMap((s) =>
      s.wordStyles.map((w) => w.fontId).filter((x): x is string => Boolean(x))
    ),
  ]);
  const usedFamilies = new Set([
    project.settings.defaultFontFamily,
    ...project.subtitles.map((s) => s.style.fontFamily),
    ...project.subtitles.flatMap((s) =>
      s.wordStyles.map((w) => w.fontFamily).filter((x): x is string => Boolean(x))
    ),
  ]);

  const referencedFonts = allFonts
    .filter((f) => usedFontIds.has(f.id) || usedFamilies.has(f.familyName))
    .map((f) => ({
      id: f.id,
      familyName: f.familyName,
      displayName: f.displayName,
      fileName: f.fileName,
      format: f.format,
    }));

  const { videoId: _omittedVideoId, ...projectWithoutLocalVideoId } = project;

  return {
    schemaVersion: PROJECT_SCHEMA_VERSION,
    app: 'Borno Studio',
    exportedAt: new Date().toISOString(),
    project: projectWithoutLocalVideoId,
    referencedFonts,
  };
}

export function exportProjectAsJSONBlob(project: ProjectRecord, allFonts: FontRecord[]): Blob {
  const payload = buildProjectExportJSON(project, allFonts);
  return new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
}

export async function exportProjectAsZipBlob(
  project: ProjectRecord,
  allFonts: FontRecord[]
): Promise<Blob> {
  const zip = new JSZip();
  const payload = buildProjectExportJSON(project, allFonts);
  zip.file('project.json', JSON.stringify(payload, null, 2));

  const fontsFolder = zip.folder('fonts');
  if (fontsFolder) {
    const refIds = new Set(payload.referencedFonts.map((rf) => rf.id));
    for (const font of allFonts) {
      if (refIds.has(font.id)) {
        const buffer = await readBlobAsArrayBuffer(font.blob);
        fontsFolder.file(`${font.id}_${font.fileName}`, buffer);
      }
    }
  }

  zip.file(
    'README.txt',
    `Borno Studio Project Backup\nProject: ${project.name}\nExported: ${payload.exportedAt}\n\nNote: Video files are not embedded as base64 to keep backups fast and mobile-friendly. Re-import your source video after restoring if needed.\n`
  );

  return zip.generateAsync({ type: 'blob' });
}

export interface ImportedProjectBundle {
  project: ProjectRecord;
  fonts: FontRecord[];
  warnings: string[];
}

export async function parseImportedProjectFile(file: File): Promise<ImportedProjectBundle> {
  const ext = getFileExtension(file.name);
  const warnings: string[] = [];

  if (ext === 'json') {
    const text = await readBlobAsText(file);
    let parsedRaw: unknown;
    try {
      parsedRaw = JSON.parse(text);
    } catch {
      throw new Error('Corrupted JSON file: could not parse project data.');
    }

    const validation = validateProjectImportJSON(parsedRaw);
    if (!validation.valid || !validation.parsed) {
      throw new Error(validation.error || 'Invalid Borno Studio project JSON.');
    }

    const data = validation.parsed;
    if (data.project.videoMeta) {
      warnings.push(
        `Source video "${data.project.videoMeta.fileName}" is not embedded in JSON backups. Please re-import the video.`
      );
    }

    const project: ProjectRecord = {
      ...data.project,
      id: generateId('proj'),
      videoId: undefined,
      updatedAt: Date.now(),
    };

    return { project, fonts: [], warnings };
  }

  if (ext === 'zip') {
    let zip: JSZip;
    try {
      zip = await JSZip.loadAsync(await readBlobAsArrayBuffer(file));
    } catch {
      throw new Error('Corrupted ZIP archive: could not read project backup.');
    }

    const projectFile = zip.file('project.json');
    if (!projectFile) {
      throw new Error('Invalid project ZIP: missing project.json.');
    }

    const text = await projectFile.async('string');
    let parsedRaw: unknown;
    try {
      parsedRaw = JSON.parse(text);
    } catch {
      throw new Error('Corrupted project.json inside ZIP archive.');
    }

    const validation = validateProjectImportJSON(parsedRaw);
    if (!validation.valid || !validation.parsed) {
      throw new Error(validation.error || 'Invalid project structure inside ZIP.');
    }

    const data = validation.parsed;
    const restoredFonts: FontRecord[] = [];

    for (const ref of data.referencedFonts || []) {
      const zipFont = zip.file(`fonts/${ref.id}_${ref.fileName}`);
      if (zipFont) {
        const fontBytes = await zipFont.async('arraybuffer');
        const blob = new Blob([fontBytes], { type: fontMimeForFormat(ref.format || getFileExtension(ref.fileName)) });
        restoredFonts.push({
          id: ref.id,
          familyName: ref.familyName,
          displayName: ref.displayName,
          fileName: ref.fileName,
          format: (ref.format || getFileExtension(ref.fileName) || 'ttf') as FontFormat,
          fileSize: blob.size,
          blob,
          isDefault: false,
          createdAt: Date.now(),
        });
      }
    }

    if (data.project.videoMeta) {
      warnings.push(
        `Source video "${data.project.videoMeta.fileName}" must be re-imported to preview and export.`
      );
    }

    const project: ProjectRecord = {
      ...data.project,
      id: generateId('proj'),
      videoId: undefined,
      updatedAt: Date.now(),
    };

    return { project, fonts: restoredFonts, warnings };
  }

  throw new Error('Unsupported backup format. Please import a .json or .zip Borno Studio project file.');
}

export function triggerBlobDownload(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}
