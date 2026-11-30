import React, { useRef } from 'react';
import {
  FolderPlus,
  FileJson,
  Archive,
  Upload,
  Copy,
  Trash2,
  Sparkles,
  FolderOpen,
} from 'lucide-react';
import { useProjectStore } from '@/stores/useProjectStore';
import { useFontStore } from '@/stores/useFontStore';
import { useUIStore } from '@/stores/useUIStore';
import {
  exportProjectAsJSONBlob,
  exportProjectAsZipBlob,
  parseImportedProjectFile,
  triggerBlobDownload,
} from '@/features/project/projectBackup';
import { createSampleBengaliProject } from '@/features/project/sampleProject';
import { t } from '@/utils/i18n';

export const ProjectPanel: React.FC = () => {
  const importInputRef = useRef<HTMLInputElement | null>(null);

  const project = useProjectStore((s) => s.project);
  const projectsList = useProjectStore((s) => s.projectsList);
  const createNewProject = useProjectStore((s) => s.createNewProject);
  const openProject = useProjectStore((s) => s.openProject);
  const duplicateProject = useProjectStore((s) => s.duplicateProject);
  const deleteProject = useProjectStore((s) => s.deleteProject);
  const loadImportedProject = useProjectStore((s) => s.loadImportedProject);

  const fonts = useFontStore((s) => s.fonts);
  const importFontRecord = useFontStore((s) => s.importFontRecord);

  const lang = useUIStore((s) => s.settings.language);
  const addToast = useUIStore((s) => s.addToast);

  const handleExportJson = () => {
    const blob = exportProjectAsJSONBlob(project, fonts);
    triggerBlobDownload(blob, `${project.name}.borno.json`);
    addToast('success', lang === 'bn' ? 'প্রজেক্ট JSON ডাউনলোড হয়েছে' : 'Project JSON exported');
  };

  const handleExportZip = async () => {
    try {
      const blob = await exportProjectAsZipBlob(project, fonts);
      triggerBlobDownload(blob, `${project.name}.borno.zip`);
      addToast('success', lang === 'bn' ? 'প্রজেক্ট ZIP ব্যাকআপ ডাউনলোড হয়েছে' : 'Project ZIP backup exported');
    } catch (err) {
      addToast('error', err instanceof Error ? err.message : 'ZIP export failed');
    }
  };

  const handleImportFile = async (file: File | undefined) => {
    if (!file) return;
    try {
      const bundle = await parseImportedProjectFile(file);
      for (const f of bundle.fonts) {
        await importFontRecord(f);
      }
      await loadImportedProject(bundle.project);
      addToast(
        'success',
        lang === 'bn'
          ? `প্রজেক্ট "${bundle.project.name}" ইমপোর্ট হয়েছে`
          : `Imported project "${bundle.project.name}"`
      );
      for (const warn of bundle.warnings) {
        addToast('warning', warn);
      }
    } catch (err) {
      addToast('error', err instanceof Error ? err.message : 'Failed to import project.');
    } finally {
      if (importInputRef.current) importInputRef.current.value = '';
    }
  };

  const handleLoadSample = async () => {
    const sample = createSampleBengaliProject();
    await loadImportedProject(sample);
    addToast(
      'success',
      lang === 'bn' ? 'ডেমো বাংলা প্রজেক্ট লোড হয়েছে!' : 'Sample Bengali project loaded!'
    );
  };

  return (
    <div className="flex h-full flex-col gap-3 overflow-y-auto p-3">
      <input
        ref={importInputRef}
        type="file"
        accept=".json,.zip,application/json,application/zip"
        className="hidden"
        onChange={(e) => handleImportFile(e.target.files?.[0])}
      />

      {/* Primary Actions */}
      <div className="grid grid-cols-2 gap-2">
        <button
          type="button"
          onClick={() => createNewProject()}
          className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-2 text-xs font-semibold text-white hover:bg-indigo-500"
        >
          <FolderPlus className="h-3.5 w-3.5" />
          {t(lang, 'newProject')}
        </button>
        <button
          type="button"
          onClick={handleLoadSample}
          className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-[var(--studio-border)] bg-[var(--studio-elevated)] px-2.5 py-2 text-xs font-medium text-[var(--studio-text)] hover:border-indigo-500"
        >
          <Sparkles className="h-3.5 w-3.5 text-amber-400" />
          <span>{lang === 'bn' ? 'ডেমো প্রজেক্ট' : 'Sample'}</span>
        </button>
      </div>

      {/* Backup & Import */}
      <div className="space-y-1.5 rounded-xl border border-[var(--studio-border)] bg-[var(--studio-elevated)]/40 p-2.5">
        <div className="text-[11px] font-bold uppercase tracking-wider text-[var(--studio-muted)]">
          Backup & Restore
        </div>
        <div className="grid grid-cols-2 gap-1.5">
          <button
            type="button"
            onClick={handleExportJson}
            className="inline-flex items-center justify-center gap-1 rounded-lg border border-[var(--studio-border)] bg-[var(--studio-panel)] py-1.5 text-[11px] font-medium text-[var(--studio-text)] hover:border-indigo-500"
          >
            <FileJson className="h-3.5 w-3.5 text-indigo-400" />
            {t(lang, 'exportJson')}
          </button>
          <button
            type="button"
            onClick={handleExportZip}
            className="inline-flex items-center justify-center gap-1 rounded-lg border border-[var(--studio-border)] bg-[var(--studio-panel)] py-1.5 text-[11px] font-medium text-[var(--studio-text)] hover:border-indigo-500"
          >
            <Archive className="h-3.5 w-3.5 text-emerald-400" />
            {t(lang, 'exportZip')}
          </button>
        </div>
        <button
          type="button"
          onClick={() => importInputRef.current?.click()}
          className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-dashed border-[var(--studio-border)] bg-[var(--studio-panel)] py-1.5 text-[11px] font-medium text-[var(--studio-text)] hover:border-indigo-500"
        >
          <Upload className="h-3.5 w-3.5" />
          {t(lang, 'importProject')}
        </button>
      </div>

      {/* Recent Projects */}
      <div className="space-y-2">
        <div className="flex items-center justify-between text-[11px] font-bold uppercase tracking-wider text-[var(--studio-muted)]">
          <span>{t(lang, 'recentProjects')}</span>
          <span>{projectsList.length}</span>
        </div>

        {projectsList.map((item) => {
          const isCurrent = item.id === project.id;
          return (
            <div
              key={item.id}
              className={`rounded-xl border p-2.5 transition ${
                isCurrent
                  ? 'border-indigo-500 bg-indigo-500/10'
                  : 'border-[var(--studio-border)] bg-[var(--studio-elevated)]/40 hover:border-[var(--studio-muted)]/50'
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <button
                  type="button"
                  onClick={() => openProject(item.id)}
                  className="min-w-0 flex-1 text-left"
                >
                  <div className="flex items-center gap-1.5">
                    <FolderOpen className="h-3.5 w-3.5 shrink-0 text-indigo-400" />
                    <span className="truncate text-xs font-bold text-[var(--studio-text)]">
                      {item.name}
                    </span>
                  </div>
                  <div className="mt-0.5 text-[10px] text-[var(--studio-muted)]">
                    {item.subtitles.length} {t(lang, 'subtitles')} ·{' '}
                    {new Date(item.updatedAt).toLocaleDateString()}
                  </div>
                </button>

                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => duplicateProject(item.id)}
                    title={t(lang, 'duplicate')}
                    className="rounded p-1 text-[var(--studio-muted)] hover:bg-[var(--studio-panel)] hover:text-[var(--studio-text)]"
                  >
                    <Copy className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => deleteProject(item.id)}
                    title={t(lang, 'delete')}
                    className="rounded p-1 text-red-400 hover:bg-red-500/15"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
