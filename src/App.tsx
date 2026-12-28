import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type * as pdfjsLib from 'pdfjs-dist';
import { ZoomIn, ZoomOut, ChevronUp, ChevronDown, CheckCircle2 } from 'lucide-react';
import type {
  Annotation,
  EditorHistoryState,
  PageItem,
  SourceDocument,
  ToolDefaults,
  ToolMode,
} from './types/editor';
import { buildPageItemsFromDoc, exportPdfDocument, openPdfJsDocument } from './lib/pdfEngine';
import {
  clearDraft,
  getDraftSummary,
  loadDraft,
  saveDraft,
  type DraftSummary,
} from './lib/autoSave';
import { generateSamplePdf } from './lib/samplePdf';
import { registerOpenWithHandlers } from './lib/launchHandler';
import { uid } from './lib/id';
import { DropzoneHome } from './components/DropzoneHome';
import { TopToolbar } from './components/TopToolbar';
import { PageSidebar } from './components/PageSidebar';
import { PdfPageCanvas } from './components/PdfPageCanvas';
import { SignatureModal } from './components/SignatureModal';

const DEFAULT_TOOL_SETTINGS: ToolDefaults = {
  fontSize: 13,
  fontFamily: 'Helvetica',
  textColor: '#0f172a',
  bold: false,
  italic: false,
  highlightColor: '#fde047',
  strokeColor: '#2563eb',
  fillColor: 'transparent',
  strokeWidth: 2,
  whiteoutColor: '#ffffff',
  opacity: 1,
};

export const App: React.FC = () => {
  const [sourceDocs, setSourceDocs] = useState<SourceDocument[]>([]);
  const [pdfjsDocs, setPdfjsDocs] = useState<Map<number, pdfjsLib.PDFDocumentProxy>>(new Map());
  const [fileName, setFileName] = useState('document-edited.pdf');

  // Undo/redo history wrapping pages + annotations
  const [history, setHistory] = useState<EditorHistoryState[]>([]);
  const [historyIndex, setHistoryIndex] = useState(-1);

  const current = historyIndex >= 0 ? history[historyIndex] : null;
  const pages = current?.pages ?? [];
  const annotations = current?.annotations ?? [];

  const [activePageId, setActivePageId] = useState<string>('');
  const [activeTool, setActiveTool] = useState<ToolMode>('edit-text');
  const [defaults, setDefaults] = useState<ToolDefaults>(DEFAULT_TOOL_SETTINGS);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [editingTextId, setEditingTextId] = useState<string | null>(null);
  const [zoom, setZoom] = useState(1.1);
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [signatureModalOpen, setSignatureModalOpen] = useState(false);
  const [isExporting, setIsExporting] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [autoSaveStatus, setAutoSaveStatus] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');
  const [lastSavedAt, setLastSavedAt] = useState<number | null>(null);
  const [savedDraftSummary, setSavedDraftSummary] = useState<DraftSummary | null>(null);

  // Separate save target handle chosen ONLY via "Save As" — never points to the original uploaded file
  const saveTargetHandleRef = useRef<FileSystemFileHandle | null>(null);
  const autoSaveTimerRef = useRef<number | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  // Check for an existing auto-saved draft on initial load
  useEffect(() => {
    getDraftSummary().then((summary) => setSavedDraftSummary(summary));
  }, []);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToast(null), 2600);
  }, []);

  const commitState = useCallback(
    (nextPages: PageItem[], nextAnnotations: Annotation[]) => {
      setHistory((prev) => {
        const sliced = prev.slice(0, historyIndex + 1);
        const updated = [...sliced, { pages: nextPages, annotations: nextAnnotations }];
        return updated.slice(-40);
      });
      setHistoryIndex((prev) => Math.min(prev + 1, 39));
    },
    [historyIndex]
  );

  const loadBytes = useCallback(
    async (bytes: Uint8Array, name: string) => {
      try {
        const pdfjsDoc = await openPdfJsDocument(bytes);
        const docItem: SourceDocument = { id: uid('doc'), name, bytes };
        const initialPages = await buildPageItemsFromDoc(pdfjsDoc, 0);

        const nextMap = new Map<number, pdfjsLib.PDFDocumentProxy>();
        nextMap.set(0, pdfjsDoc);

        setSourceDocs([docItem]);
        setPdfjsDocs(nextMap);
        saveTargetHandleRef.current = null; // never keep a handle tied to a previous document
        setFileName(name.replace(/\.pdf$/i, '') + '-edited.pdf');
        setHistory([{ pages: initialPages, annotations: [] }]);
        setHistoryIndex(0);
        setActivePageId(initialPages[0]?.id ?? '');
        setSelectedId(null);
        setEditingTextId(null);
        setActiveTool('edit-text');
        setAutoSaveStatus('idle');
        showToast(`Opened "${name}" (${initialPages.length} pages)`);
      } catch (err) {
        console.error(err);
        showToast('Could not open PDF file. It may be corrupted or encrypted.');
      }
    },
    [showToast]
  );

  // Support OS "Open With -> PDF Local Studio" (PWA Launch Queue + Electron IPC)
  useEffect(() => {
    return registerOpenWithHandlers(({ name, bytes }) => {
      loadBytes(bytes, name);
    });
  }, [loadBytes]);

  const handleOpenFile = useCallback(
    async (file: File) => {
      const buffer = await file.arrayBuffer();
      await loadBytes(new Uint8Array(buffer), file.name);
    },
    [loadBytes]
  );

  const handleLoadSample = useCallback(async () => {
    const bytes = await generateSamplePdf();
    await loadBytes(bytes, 'sample-proposal.pdf');
  }, [loadBytes]);

  const handleCreateBlank = useCallback(() => {
    const blankPage: PageItem = {
      id: uid('pg'),
      sourceDocIndex: -1,
      sourcePageIndex: -1,
      baseRotation: 0,
      extraRotation: 0,
      width: 612,
      height: 792,
      isBlank: true,
    };
    setSourceDocs([]);
    setPdfjsDocs(new Map());
    saveTargetHandleRef.current = null;
    setFileName('untitled-document.pdf');
    setHistory([{ pages: [blankPage], annotations: [] }]);
    setHistoryIndex(0);
    setActivePageId(blankPage.id);
    setSelectedId(null);
    setEditingTextId(null);
    setActiveTool('add-text');
    setAutoSaveStatus('idle');
    showToast('Created blank PDF document');
  }, [showToast]);

  const handleMergePdf = useCallback(
    async (file: File) => {
      if (!current) return;
      try {
        const buffer = await file.arrayBuffer();
        const bytes = new Uint8Array(buffer);
        const pdfjsDoc = await openPdfJsDocument(bytes);
        const newDocIndex = sourceDocs.length;
        const addedPages = await buildPageItemsFromDoc(pdfjsDoc, newDocIndex);

        setSourceDocs((prev) => [...prev, { id: uid('doc'), name: file.name, bytes }]);
        setPdfjsDocs((prev) => {
          const next = new Map(prev);
          next.set(newDocIndex, pdfjsDoc);
          return next;
        });
        commitState([...pages, ...addedPages], annotations);
        showToast(`Appended ${addedPages.length} page(s) from "${file.name}"`);
      } catch (err) {
        console.error(err);
        showToast('Failed to merge PDF file.');
      }
    },
    [annotations, commitState, current, pages, showToast, sourceDocs.length]
  );

  const handleUndo = useCallback(() => {
    if (historyIndex > 0) {
      setHistoryIndex((i) => i - 1);
      setSelectedId(null);
      setEditingTextId(null);
    }
  }, [historyIndex]);

  const handleRedo = useCallback(() => {
    if (historyIndex < history.length - 1) {
      setHistoryIndex((i) => i + 1);
      setSelectedId(null);
      setEditingTextId(null);
    }
  }, [history.length, historyIndex]);

  const handleAddAnnotation = useCallback(
    (ann: Annotation) => {
      commitState(pages, [...annotations, ann]);
    },
    [annotations, commitState, pages]
  );

  const handleUpdateAnnotation = useCallback(
    (id: string, patch: Partial<Annotation>, recordHistory = true) => {
      const nextAnns = annotations.map((a) =>
        a.id === id ? ({ ...a, ...patch } as Annotation) : a
      );
      if (recordHistory) {
        commitState(pages, nextAnns);
      } else {
        setHistory((prev) => {
          const copy = [...prev];
          if (copy[historyIndex]) {
            copy[historyIndex] = { ...copy[historyIndex], annotations: nextAnns };
          }
          return copy;
        });
      }
    },
    [annotations, commitState, historyIndex, pages]
  );

  const handleDeleteSelected = useCallback(() => {
    if (!selectedId) return;
    commitState(
      pages,
      annotations.filter((a) => a.id !== selectedId)
    );
    setSelectedId(null);
    setEditingTextId(null);
  }, [annotations, commitState, pages, selectedId]);

  const handleDuplicateSelected = useCallback(() => {
    if (!selectedId) return;
    const orig = annotations.find((a) => a.id === selectedId);
    if (!orig) return;
    const clone: Annotation =
      orig.type === 'draw'
        ? { ...orig, id: uid('ink'), points: orig.points.map((p) => ({ x: p.x + 14, y: p.y + 14 })) }
        : { ...orig, id: uid('ann'), x: orig.x + 14, y: orig.y + 14 };
    commitState(pages, [...annotations, clone]);
    setSelectedId(clone.id);
  }, [annotations, commitState, pages, selectedId]);

  const handlePlaceImageOrSignature = useCallback(
    (dataUrl: string, aspectRatio: number, kind: 'image' | 'signature') => {
      const targetPage = pages.find((p) => p.id === activePageId) || pages[0];
      if (!targetPage) return;
      const width = kind === 'signature' ? 180 : 200;
      const height = Math.max(40, width / Math.max(0.2, aspectRatio));
      const id = uid(kind === 'signature' ? 'sig' : 'img');
      handleAddAnnotation({
        id,
        pageId: targetPage.id,
        type: kind,
        x: Math.max(24, (targetPage.width - width) / 2),
        y: Math.max(24, (targetPage.height - height) / 2),
        width,
        height,
        dataUrl,
        aspectRatio,
      });
      setSelectedId(id);
      setActiveTool('select');
      showToast(kind === 'signature' ? 'Signature placed — drag or resize as needed' : 'Image inserted');
    },
    [activePageId, handleAddAnnotation, pages, showToast]
  );

  // Page operations
  const handleRotatePage = useCallback(
    (pageId: string) => {
      const nextPages = pages.map((p) => {
        if (p.id !== pageId) return p;
        return {
          ...p,
          extraRotation: (p.extraRotation + 90) % 360,
          width: p.height,
          height: p.width,
        };
      });
      commitState(nextPages, annotations);
    },
    [annotations, commitState, pages]
  );

  const handleDuplicatePage = useCallback(
    (pageId: string) => {
      const idx = pages.findIndex((p) => p.id === pageId);
      if (idx === -1) return;
      const orig = pages[idx];
      const copyPage: PageItem = { ...orig, id: uid('pg') };
      const copyAnns: Annotation[] = annotations
        .filter((a) => a.pageId === orig.id)
        .map((a) => ({ ...a, id: uid('ann'), pageId: copyPage.id }));
      const nextPages = [...pages.slice(0, idx + 1), copyPage, ...pages.slice(idx + 1)];
      commitState(nextPages, [...annotations, ...copyAnns]);
      setActivePageId(copyPage.id);
    },
    [annotations, commitState, pages]
  );

  const handleDeletePage = useCallback(
    (pageId: string) => {
      if (pages.length <= 1) return;
      const nextPages = pages.filter((p) => p.id !== pageId);
      const nextAnns = annotations.filter((a) => a.pageId !== pageId);
      commitState(nextPages, nextAnns);
      if (activePageId === pageId) setActivePageId(nextPages[0]?.id ?? '');
    },
    [activePageId, annotations, commitState, pages]
  );

  const handleAddBlankPage = useCallback(() => {
    const refPage = pages.find((p) => p.id === activePageId) || pages[pages.length - 1];
    const blank: PageItem = {
      id: uid('pg'),
      sourceDocIndex: -1,
      sourcePageIndex: -1,
      baseRotation: 0,
      extraRotation: 0,
      width: refPage?.width ?? 612,
      height: refPage?.height ?? 792,
      isBlank: true,
    };
    commitState([...pages, blank], annotations);
    setActivePageId(blank.id);
    showToast('Added blank page');
  }, [activePageId, annotations, commitState, pages, showToast]);

  const handleReorderPages = useCallback(
    (fromIndex: number, toIndex: number) => {
      const next = [...pages];
      const [moved] = next.splice(fromIndex, 1);
      next.splice(toIndex, 0, moved);
      commitState(next, annotations);
    },
    [annotations, commitState, pages]
  );

  const scrollToPage = useCallback((pageId: string) => {
    setActivePageId(pageId);
    const el = document.getElementById(`pdf-page-${pageId}`);
    el?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, []);

  // Resume or discard auto-saved draft from IndexedDB
  const handleResumeDraft = useCallback(async () => {
    const draft = await loadDraft();
    if (!draft || draft.pages.length === 0) return;
    try {
      const nextMap = new Map<number, pdfjsLib.PDFDocumentProxy>();
      for (let i = 0; i < draft.sourceDocs.length; i++) {
        const doc = await openPdfJsDocument(draft.sourceDocs[i].bytes);
        nextMap.set(i, doc);
      }
      saveTargetHandleRef.current = null;
      setSourceDocs(draft.sourceDocs);
      setPdfjsDocs(nextMap);
      setFileName(draft.fileName);
      setHistory([{ pages: draft.pages, annotations: draft.annotations }]);
      setHistoryIndex(0);
      setActivePageId(draft.pages[0]?.id ?? '');
      setSelectedId(null);
      setEditingTextId(null);
      setActiveTool('edit-text');
      setLastSavedAt(draft.savedAt);
      setAutoSaveStatus('saved');
      showToast(`Resumed auto-saved draft "${draft.fileName}"`);
    } catch (err) {
      console.error(err);
      showToast('Failed to resume saved draft.');
    }
  }, [showToast]);

  const handleDiscardDraft = useCallback(async () => {
    await clearDraft();
    setSavedDraftSummary(null);
    showToast('Discarded auto-saved draft');
  }, [showToast]);

  // Debounced auto-save to IndexedDB whenever document state changes (never touches original file)
  useEffect(() => {
    if (pages.length === 0) return;
    if (autoSaveTimerRef.current) window.clearTimeout(autoSaveTimerRef.current);
    setAutoSaveStatus('saving');
    autoSaveTimerRef.current = window.setTimeout(async () => {
      try {
        const ts = await saveDraft(fileName, sourceDocs, pages, annotations);
        setLastSavedAt(ts);
        setAutoSaveStatus('saved');
        setSavedDraftSummary({
          fileName,
          savedAt: ts,
          pageCount: pages.length,
          annotationCount: annotations.length,
        });
      } catch (err) {
        console.error('Auto-save failed:', err);
        setAutoSaveStatus('error');
      }
    }, 1000);
    return () => {
      if (autoSaveTimerRef.current) window.clearTimeout(autoSaveTimerRef.current);
    };
  }, [annotations, fileName, pages, sourceDocs]);

  const downloadBytes = useCallback((outBytes: Uint8Array, targetName: string) => {
    const safeName = targetName.toLowerCase().endsWith('.pdf') ? targetName : `${targetName}.pdf`;
    const blob = new Blob([outBytes as BlobPart], { type: 'application/pdf' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = safeName;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }, []);

  const handleExport = useCallback(async () => {
    if (pages.length === 0) return;
    setIsExporting(true);
    setEditingTextId(null);
    try {
      const outBytes = await exportPdfDocument(sourceDocs, pages, annotations);
      downloadBytes(outBytes, fileName);
      showToast('PDF exported locally!');
    } catch (err) {
      console.error(err);
      showToast('Export failed. Check console for details.');
    } finally {
      setIsExporting(false);
    }
  }, [annotations, downloadBytes, fileName, pages, showToast, sourceDocs]);

  // Save As: lets the user choose a new destination file (never touching the original PDF)
  const handleSaveAs = useCallback(async () => {
    if (pages.length === 0) return;
    setIsExporting(true);
    setEditingTextId(null);
    try {
      const safeName = fileName.toLowerCase().endsWith('.pdf') ? fileName : `${fileName}.pdf`;
      const outBytes = await exportPdfDocument(sourceDocs, pages, annotations);
      const ts = await saveDraft(safeName, sourceDocs, pages, annotations);
      setLastSavedAt(ts);
      setAutoSaveStatus('saved');

      const w = window as Window & {
        showSaveFilePicker?: (opts?: {
          suggestedName?: string;
          types?: Array<{ description: string; accept: Record<string, string[]> }>;
        }) => Promise<FileSystemFileHandle>;
      };

      if (w.showSaveFilePicker) {
        const handle = await w.showSaveFilePicker({
          suggestedName: safeName,
          types: [{ description: 'PDF Document', accept: { 'application/pdf': ['.pdf'] } }],
        });
        const writable = await handle.createWritable();
        await writable.write(outBytes as BlobPart);
        await writable.close();
        saveTargetHandleRef.current = handle;
        setFileName(handle.name);
        showToast(`Saved as "${handle.name}"`);
      } else {
        const entered = window.prompt('Save edited PDF copy as:', safeName);
        if (!entered) return;
        const chosen = entered.toLowerCase().endsWith('.pdf') ? entered : `${entered}.pdf`;
        setFileName(chosen);
        downloadBytes(outBytes, chosen);
        showToast(`Saved as "${chosen}"`);
      }
    } catch (err) {
      if ((err as DOMException)?.name === 'AbortError') return;
      console.error(err);
      showToast('Save As failed. Check console for details.');
    } finally {
      setIsExporting(false);
    }
  }, [annotations, downloadBytes, fileName, pages, showToast, sourceDocs]);

  // Save: writes to the separate "Save As" target handle if set, otherwise saves an edited copy
  // and snapshots the auto-saved draft. Never modifies the original source file.
  const handleSave = useCallback(async () => {
    if (pages.length === 0) return;
    setIsExporting(true);
    setEditingTextId(null);
    try {
      const safeName = fileName.toLowerCase().endsWith('.pdf') ? fileName : `${fileName}.pdf`;
      const outBytes = await exportPdfDocument(sourceDocs, pages, annotations);
      const ts = await saveDraft(safeName, sourceDocs, pages, annotations);
      setLastSavedAt(ts);
      setAutoSaveStatus('saved');

      if (saveTargetHandleRef.current) {
        const writable = await saveTargetHandleRef.current.createWritable();
        await writable.write(outBytes as BlobPart);
        await writable.close();
        showToast(`Saved "${saveTargetHandleRef.current.name}"`);
      } else {
        downloadBytes(outBytes, safeName);
        showToast(`Saved copy "${safeName}" (original unchanged)`);
      }
    } catch (err) {
      console.error(err);
      showToast('Save failed. Check console for details.');
    } finally {
      setIsExporting(false);
    }
  }, [annotations, downloadBytes, fileName, pages, showToast, sourceDocs]);

  // Keyboard shortcuts
  useEffect(() => {
    if (pages.length === 0) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isInput =
        target?.tagName === 'INPUT' ||
        target?.tagName === 'TEXTAREA' ||
        target?.isContentEditable;

      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        if (e.shiftKey) handleSaveAs();
        else handleSave();
        return;
      }

      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') {
        if (isInput) return;
        e.preventDefault();
        if (e.shiftKey) handleRedo();
        else handleUndo();
        return;
      }
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'y') {
        if (isInput) return;
        e.preventDefault();
        handleRedo();
        return;
      }

      if (e.key === 'Escape') {
        setEditingTextId(null);
        setSelectedId(null);
        return;
      }

      if (isInput) return;

      if ((e.key === 'Delete' || e.key === 'Backspace') && selectedId) {
        e.preventDefault();
        handleDeleteSelected();
      } else if (e.key.toLowerCase() === 'v') setActiveTool('select');
      else if (e.key.toLowerCase() === 'e') setActiveTool('edit-text');
      else if (e.key.toLowerCase() === 't') setActiveTool('add-text');
      else if (e.key.toLowerCase() === 'h') setActiveTool('highlight');
      else if (e.key.toLowerCase() === 'd') setActiveTool('draw');
      else if (e.key.toLowerCase() === 'w') setActiveTool('whiteout');
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleDeleteSelected, handleRedo, handleSave, handleSaveAs, handleUndo, pages.length, selectedId]);

  const selectedAnnotation = useMemo(
    () => annotations.find((a) => a.id === selectedId) ?? null,
    [annotations, selectedId]
  );

  const activePageIndex = Math.max(
    0,
    pages.findIndex((p) => p.id === activePageId)
  );

  if (pages.length === 0) {
    return (
      <DropzoneHome
        onOpenFile={handleOpenFile}
        onLoadSample={handleLoadSample}
        onCreateBlank={handleCreateBlank}
        savedDraft={savedDraftSummary}
        onResumeDraft={handleResumeDraft}
        onDiscardDraft={handleDiscardDraft}
      />
    );
  }

  return (
    <div className="h-screen flex flex-col bg-[#eef0f3] overflow-hidden">
      <TopToolbar
        fileName={fileName}
        onFileNameChange={setFileName}
        activeTool={activeTool}
        onSelectTool={(t) => {
          setActiveTool(t);
          setEditingTextId(null);
        }}
        defaults={defaults}
        onUpdateDefaults={(patch) => setDefaults((d) => ({ ...d, ...patch }))}
        selectedAnnotation={selectedAnnotation}
        onUpdateSelected={(patch) => {
          if (selectedId) handleUpdateAnnotation(selectedId, patch, true);
        }}
        onDeleteSelected={handleDeleteSelected}
        onDuplicateSelected={handleDuplicateSelected}
        canUndo={historyIndex > 0}
        canRedo={historyIndex < history.length - 1}
        onUndo={handleUndo}
        onRedo={handleRedo}
        onExport={handleExport}
        onSave={handleSave}
        onSaveAs={handleSaveAs}
        isExporting={isExporting}
        autoSaveStatus={autoSaveStatus}
        lastSavedAt={lastSavedAt}
        onOpenNewPdf={handleOpenFile}
        onMergePdf={handleMergePdf}
        onAddImage={(url, ratio) => handlePlaceImageOrSignature(url, ratio, 'image')}
        onOpenSignatureModal={() => setSignatureModalOpen(true)}
        sidebarOpen={sidebarOpen}
        onToggleSidebar={() => setSidebarOpen((o) => !o)}
        onGoHome={() => {
          setHistory([]);
          setHistoryIndex(-1);
          setSourceDocs([]);
          setPdfjsDocs(new Map());
          saveTargetHandleRef.current = null;
          setSelectedId(null);
          setEditingTextId(null);
          getDraftSummary().then((summary) => setSavedDraftSummary(summary));
        }}
      />

      <div className="flex-1 flex min-h-0 overflow-hidden">
        {sidebarOpen && (
          <PageSidebar
            pages={pages}
            activePageId={activePageId}
            pdfjsDocs={pdfjsDocs}
            onSelectPage={scrollToPage}
            onRotatePage={handleRotatePage}
            onDuplicatePage={handleDuplicatePage}
            onDeletePage={handleDeletePage}
            onAddBlankPage={handleAddBlankPage}
            onReorderPages={handleReorderPages}
          />
        )}

        {/* Scrollable PDF Canvas Workspace */}
        <main
          className="flex-1 overflow-auto relative py-8 px-6"
          onPointerDown={(e) => {
            if (e.target === e.currentTarget || (e.target as HTMLElement).dataset.workspaceBg === 'true') {
              setEditingTextId(null);
              setSelectedId(null);
            }
          }}
        >
          <div data-workspace-bg="true" className="flex flex-col items-center gap-8 pb-20">
            {pages.map((page, index) => (
              <PdfPageCanvas
                key={page.id}
                page={page}
                pageNumber={index + 1}
                pdfjsDoc={pdfjsDocs.get(page.sourceDocIndex)}
                zoom={zoom}
                activeTool={activeTool}
                defaults={defaults}
                annotations={annotations.filter((a) => a.pageId === page.id)}
                selectedId={selectedId}
                editingTextId={editingTextId}
                onSelectAnnotation={setSelectedId}
                onStartEditText={setEditingTextId}
                onAddAnnotation={handleAddAnnotation}
                onUpdateAnnotation={handleUpdateAnnotation}
                onSwitchToSelect={() => setActiveTool('select')}
                onVisible={setActivePageId}
              />
            ))}
          </div>

          {/* Floating Zoom & Page Navigation Bar */}
          <div className="fixed bottom-5 left-1/2 -translate-x-1/2 z-30 flex items-center gap-1 bg-slate-900/90 backdrop-blur-md text-white px-2.5 py-1.5 rounded-full shadow-xl border border-white/10 text-xs">
            <button
              onClick={() => {
                const prev = pages[Math.max(0, activePageIndex - 1)];
                if (prev) scrollToPage(prev.id);
              }}
              disabled={activePageIndex <= 0}
              className="p-1 rounded-full hover:bg-white/15 disabled:opacity-35 cursor-pointer"
              title="Previous page"
            >
              <ChevronUp className="w-4 h-4" />
            </button>
            <span className="px-1.5 font-medium tabular-nums">
              {activePageIndex + 1} / {pages.length}
            </span>
            <button
              onClick={() => {
                const next = pages[Math.min(pages.length - 1, activePageIndex + 1)];
                if (next) scrollToPage(next.id);
              }}
              disabled={activePageIndex >= pages.length - 1}
              className="p-1 rounded-full hover:bg-white/15 disabled:opacity-35 cursor-pointer"
              title="Next page"
            >
              <ChevronDown className="w-4 h-4" />
            </button>

            <div className="w-px h-4 bg-white/20 mx-1.5" />

            <button
              onClick={() => setZoom((z) => Math.max(0.5, Math.round((z - 0.15) * 100) / 100))}
              className="p-1 rounded-full hover:bg-white/15 cursor-pointer"
              title="Zoom out"
            >
              <ZoomOut className="w-4 h-4" />
            </button>
            <button
              onClick={() => setZoom(1)}
              className="px-2 py-0.5 rounded-full hover:bg-white/15 font-medium tabular-nums cursor-pointer"
              title="Reset zoom to 100%"
            >
              {Math.round(zoom * 100)}%
            </button>
            <button
              onClick={() => setZoom((z) => Math.min(2.4, Math.round((z + 0.15) * 100) / 100))}
              className="p-1 rounded-full hover:bg-white/15 cursor-pointer"
              title="Zoom in"
            >
              <ZoomIn className="w-4 h-4" />
            </button>
          </div>
        </main>
      </div>

      {/* Signature Modal */}
      <SignatureModal
        isOpen={signatureModalOpen}
        onClose={() => setSignatureModalOpen(false)}
        onSave={(dataUrl, aspectRatio) =>
          handlePlaceImageOrSignature(dataUrl, aspectRatio, 'signature')
        }
      />

      {/* Toast Notification */}
      {toast && (
        <div className="fixed bottom-16 right-6 z-50 flex items-center gap-2 bg-slate-900 text-white text-xs font-medium px-4 py-2.5 rounded-xl shadow-lg animate-fade-in">
          <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
          <span>{toast}</span>
        </div>
      )}
    </div>
  );
};

export default App;
