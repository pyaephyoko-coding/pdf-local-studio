import React, { useCallback, useRef, useState } from 'react';
import {
  FileText,
  Upload,
  ShieldCheck,
  WifiOff,
  Sparkles,
  FilePlus2,
  Type,
  Highlighter,
  PenTool,
  Layers,
  History,
  Trash2,
} from 'lucide-react';
import type { DraftSummary } from '../lib/autoSave';

interface DropzoneHomeProps {
  onOpenFile: (file: File) => void;
  onLoadSample: () => void;
  onCreateBlank: () => void;
  savedDraft?: DraftSummary | null;
  onResumeDraft?: () => void;
  onDiscardDraft?: () => void;
}

export const DropzoneHome: React.FC<DropzoneHomeProps> = ({
  onOpenFile,
  onLoadSample,
  onCreateBlank,
  savedDraft,
  onResumeDraft,
  onDiscardDraft,
}) => {
  const inputRef = useRef<HTMLInputElement>(null);
  const [isDragging, setIsDragging] = useState(false);

  const handleDrop = useCallback(
    (e: React.DragEvent) => {
      e.preventDefault();
      setIsDragging(false);
      const file = Array.from(e.dataTransfer.files).find(
        (f) => f.type === 'application/pdf' || f.name.toLowerCase().endsWith('.pdf')
      );
      if (file) onOpenFile(file);
    },
    [onOpenFile]
  );

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) onOpenFile(file);
    e.target.value = '';
  };

  return (
    <div className="min-h-screen bg-[#f4f5f7] flex flex-col">
      {/* Minimal top header */}
      <header className="h-16 px-6 flex items-center justify-between bg-white border-b border-slate-200/80">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-blue-600 text-white flex items-center justify-center shadow-sm shadow-blue-600/20">
            <FileText className="w-5 h-5" />
          </div>
          <div>
            <h1 className="text-base font-bold tracking-tight text-slate-900 leading-none">
              PDF Local Studio
            </h1>
            <p className="text-[11px] text-slate-500 mt-0.5">Offline PDF Editor</p>
          </div>
        </div>
        <div className="flex items-center gap-2 text-xs font-medium text-emerald-700 bg-emerald-50 border border-emerald-200/70 px-3 py-1.5 rounded-full">
          <WifiOff className="w-3.5 h-3.5" />
          <span>100% Local &amp; Offline</span>
        </div>
      </header>

      {/* Main hero / dropzone */}
      <main className="flex-1 flex flex-col items-center justify-center px-6 py-12">
        <div className="max-w-3xl w-full text-center mb-8 animate-fade-in">
          <h2 className="text-3xl sm:text-4xl font-extrabold tracking-tight text-slate-900">
            Edit PDFs directly in your browser.
          </h2>
          <p className="text-slate-600 mt-3 text-base max-w-xl mx-auto">
            No uploads. No cloud servers. Open any PDF, edit existing text content, highlight,
            draw, whiteout, add signatures, organize pages, and export locally.
          </p>
        </div>

        {savedDraft && onResumeDraft && (
          <div className="max-w-2xl w-full mb-5 bg-emerald-50/90 border border-emerald-200 rounded-xl px-4 py-3 flex items-center justify-between gap-3 animate-fade-in">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-9 h-9 rounded-lg bg-emerald-100 text-emerald-700 flex items-center justify-center shrink-0">
                <History className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <div className="text-xs font-semibold text-emerald-900 truncate">
                  Auto-saved draft: {savedDraft.fileName}
                </div>
                <div className="text-[11px] text-emerald-700">
                  {savedDraft.pageCount} page(s) · {savedDraft.annotationCount} edit(s) · Saved{' '}
                  {new Date(savedDraft.savedAt).toLocaleString([], {
                    month: 'short',
                    day: 'numeric',
                    hour: '2-digit',
                    minute: '2-digit',
                  })}
                </div>
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              {onDiscardDraft && (
                <button
                  onClick={onDiscardDraft}
                  title="Discard saved draft"
                  className="p-1.5 rounded-lg text-emerald-700/70 hover:text-red-600 hover:bg-red-50 transition cursor-pointer"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              )}
              <button
                onClick={onResumeDraft}
                className="px-3.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold transition cursor-pointer"
              >
                Resume Draft
              </button>
            </div>
          </div>
        )}

        <div
          onDragOver={(e) => {
            e.preventDefault();
            setIsDragging(true);
          }}
          onDragLeave={() => setIsDragging(false)}
          onDrop={handleDrop}
          className={`max-w-2xl w-full rounded-2xl border-2 border-dashed p-10 sm:p-14 transition-all duration-200 bg-white shadow-sm ${
            isDragging
              ? 'border-blue-500 bg-blue-50/70 scale-[1.01] shadow-lg shadow-blue-500/10'
              : 'border-slate-300 hover:border-blue-400'
          }`}
        >
          <input
            ref={inputRef}
            type="file"
            accept="application/pdf,.pdf"
            className="hidden"
            onChange={handleFileChange}
          />

          <div className="flex flex-col items-center text-center">
            <div className="w-16 h-16 rounded-2xl bg-blue-50 text-blue-600 flex items-center justify-center mb-5">
              <Upload className="w-8 h-8" />
            </div>

            <button
              onClick={() => inputRef.current?.click()}
              className="px-7 py-3.5 rounded-xl bg-blue-600 hover:bg-blue-700 active:scale-[0.99] text-white font-semibold text-sm shadow-md shadow-blue-600/20 transition cursor-pointer"
            >
              Choose PDF File
            </button>

            <p className="text-sm text-slate-500 mt-3">
              or drag and drop your PDF document here
            </p>

            <div className="mt-7 pt-6 border-t border-slate-100 w-full flex flex-wrap items-center justify-center gap-3">
              <button
                onClick={onLoadSample}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium text-slate-700 bg-slate-100 hover:bg-slate-200/80 transition cursor-pointer"
              >
                <Sparkles className="w-4 h-4 text-amber-500" />
                Try Sample PDF
              </button>
              <button
                onClick={onCreateBlank}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium text-slate-700 bg-slate-100 hover:bg-slate-200/80 transition cursor-pointer"
              >
                <FilePlus2 className="w-4 h-4 text-blue-600" />
                Start Blank PDF
              </button>
            </div>
          </div>
        </div>

        {/* Feature pills */}
        <div className="max-w-3xl w-full grid grid-cols-2 sm:grid-cols-4 gap-3 mt-10">
          {[
            { icon: Type, label: 'Edit Existing Text', desc: 'In-place content edits' },
            { icon: Highlighter, label: 'Annotate & Mark', desc: 'Highlight, draw, shapes' },
            { icon: PenTool, label: 'Sign & Whiteout', desc: 'Handwritten or typed' },
            { icon: Layers, label: 'Manage Pages', desc: 'Reorder, rotate, merge' },
          ].map(({ icon: Icon, label, desc }) => (
            <div
              key={label}
              className="bg-white/90 border border-slate-200/70 rounded-xl p-3.5 text-left"
            >
              <Icon className="w-4 h-4 text-blue-600 mb-2" />
              <div className="text-xs font-semibold text-slate-900">{label}</div>
              <div className="text-[11px] text-slate-500 mt-0.5">{desc}</div>
            </div>
          ))}
        </div>

        <div className="mt-8 flex items-center gap-2 text-xs text-slate-500">
          <ShieldCheck className="w-4 h-4 text-emerald-600" />
          <span>Files never leave your device. Powered locally by PDF.js &amp; pdf-lib.</span>
        </div>
      </main>
    </div>
  );
};
