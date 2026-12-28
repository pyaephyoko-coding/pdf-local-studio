import React, { useRef } from 'react';
import {
  FileText,
  MousePointer2,
  TextCursorInput,
  Type,
  Highlighter,
  PenLine,
  Eraser,
  Square,
  Circle,
  Minus,
  ArrowUpRight,
  ImagePlus,
  PenTool,
  Undo2,
  Redo2,
  Download,
  Save,
  SaveAll,
  Check,
  Loader2,
  PanelLeft,
  FilePlus,
  FolderOpen,
  Bold,
  Italic,
  Trash2,
  Copy,
  Home,
} from 'lucide-react';
import type { Annotation, FontFamilyKey, ToolDefaults, ToolMode } from '../types/editor';

interface TopToolbarProps {
  fileName: string;
  onFileNameChange: (name: string) => void;
  activeTool: ToolMode;
  onSelectTool: (tool: ToolMode) => void;
  defaults: ToolDefaults;
  onUpdateDefaults: (patch: Partial<ToolDefaults>) => void;
  selectedAnnotation: Annotation | null;
  onUpdateSelected: (patch: Partial<Annotation>) => void;
  onDeleteSelected: () => void;
  onDuplicateSelected: () => void;
  canUndo: boolean;
  canRedo: boolean;
  onUndo: () => void;
  onRedo: () => void;
  onExport: () => void;
  onSave: () => void;
  onSaveAs: () => void;
  isExporting: boolean;
  autoSaveStatus: 'idle' | 'saving' | 'saved' | 'error';
  lastSavedAt: number | null;
  onOpenNewPdf: (file: File) => void;
  onMergePdf: (file: File) => void;
  onAddImage: (dataUrl: string, aspectRatio: number) => void;
  onOpenSignatureModal: () => void;
  sidebarOpen: boolean;
  onToggleSidebar: () => void;
  onGoHome: () => void;
}

const TOOL_BUTTONS: Array<{ id: ToolMode; label: string; icon: React.FC<{ className?: string }>; title: string }> = [
  { id: 'select', label: 'Select', icon: MousePointer2, title: 'Select & move items (V)' },
  { id: 'edit-text', label: 'Edit Text', icon: TextCursorInput, title: 'Click existing PDF text to edit in place (E)' },
  { id: 'add-text', label: 'Add Text', icon: Type, title: 'Add new text box (T)' },
  { id: 'highlight', label: 'Highlight', icon: Highlighter, title: 'Highlight area (H)' },
  { id: 'draw', label: 'Draw', icon: PenLine, title: 'Freehand draw (D)' },
  { id: 'whiteout', label: 'Whiteout', icon: Eraser, title: 'Cover or redact content (W)' },
  { id: 'rect', label: 'Rect', icon: Square, title: 'Rectangle shape' },
  { id: 'circle', label: 'Circle', icon: Circle, title: 'Ellipse shape' },
  { id: 'line', label: 'Line', icon: Minus, title: 'Line' },
  { id: 'arrow', label: 'Arrow', icon: ArrowUpRight, title: 'Arrow' },
];

const QUICK_COLORS = ['#0f172a', '#2563eb', '#dc2626', '#16a34a', '#d97706', '#7c3aed', '#ffffff'];
const HIGHLIGHT_COLORS = ['#fde047', '#86efac', '#93c5fd', '#f9a8d4', '#fdba74'];

export const TopToolbar: React.FC<TopToolbarProps> = ({
  fileName,
  onFileNameChange,
  activeTool,
  onSelectTool,
  defaults,
  onUpdateDefaults,
  selectedAnnotation,
  onUpdateSelected,
  onDeleteSelected,
  onDuplicateSelected,
  canUndo,
  canRedo,
  onUndo,
  onRedo,
  onExport,
  onSave,
  onSaveAs,
  isExporting,
  autoSaveStatus,
  lastSavedAt,
  onOpenNewPdf,
  onMergePdf,
  onAddImage,
  onOpenSignatureModal,
  sidebarOpen,
  onToggleSidebar,
  onGoHome,
}) => {
  const imageInputRef = useRef<HTMLInputElement>(null);
  const openPdfInputRef = useRef<HTMLInputElement>(null);
  const mergeInputRef = useRef<HTMLInputElement>(null);

  const handleOpenPdfPicked = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) onOpenNewPdf(file);
    e.target.value = '';
  };

  const handleImagePicked = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = reader.result as string;
      const img = new Image();
      img.onload = () => {
        onAddImage(dataUrl, img.width / Math.max(1, img.height));
      };
      img.src = dataUrl;
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const handleMergePicked = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) onMergePdf(file);
    e.target.value = '';
  };

  const showTextControls =
    activeTool === 'add-text' || activeTool === 'edit-text' || selectedAnnotation?.type === 'text';
  const showHighlightControls =
    activeTool === 'highlight' || selectedAnnotation?.type === 'highlight';
  const showStrokeControls =
    activeTool === 'draw' ||
    activeTool === 'rect' ||
    activeTool === 'circle' ||
    activeTool === 'line' ||
    activeTool === 'arrow' ||
    selectedAnnotation?.type === 'draw' ||
    selectedAnnotation?.type === 'rect' ||
    selectedAnnotation?.type === 'circle' ||
    selectedAnnotation?.type === 'line' ||
    selectedAnnotation?.type === 'arrow';
  const showWhiteoutControls =
    activeTool === 'whiteout' || selectedAnnotation?.type === 'whiteout';

  const currentFontFamily: FontFamilyKey =
    selectedAnnotation?.type === 'text' ? selectedAnnotation.fontFamily : defaults.fontFamily;
  const currentFontSize =
    selectedAnnotation?.type === 'text' ? selectedAnnotation.fontSize : defaults.fontSize;
  const currentBold =
    selectedAnnotation?.type === 'text' ? selectedAnnotation.bold : defaults.bold;
  const currentItalic =
    selectedAnnotation?.type === 'text' ? selectedAnnotation.italic : defaults.italic;
  const currentTextColor =
    selectedAnnotation?.type === 'text' ? selectedAnnotation.color : defaults.textColor;

  const currentStrokeColor =
    selectedAnnotation && 'strokeColor' in selectedAnnotation
      ? selectedAnnotation.strokeColor
      : defaults.strokeColor;
  const currentStrokeWidth =
    selectedAnnotation && 'strokeWidth' in selectedAnnotation
      ? selectedAnnotation.strokeWidth
      : defaults.strokeWidth;
  const currentFillColor =
    selectedAnnotation && 'fillColor' in selectedAnnotation
      ? selectedAnnotation.fillColor
      : defaults.fillColor;
  const currentHighlightColor =
    selectedAnnotation?.type === 'highlight' ? selectedAnnotation.color : defaults.highlightColor;
  const currentWhiteoutColor =
    selectedAnnotation?.type === 'whiteout' ? selectedAnnotation.color : defaults.whiteoutColor;

  return (
    <header className="bg-white border-b border-slate-200/90 z-30 shrink-0 shadow-[0_1px_2px_rgba(0,0,0,0.03)]">
      {/* Hidden file inputs */}
      <input
        ref={imageInputRef}
        type="file"
        accept="image/png,image/jpeg,image/jpg"
        className="hidden"
        onChange={handleImagePicked}
      />
      <input
        ref={openPdfInputRef}
        type="file"
        accept="application/pdf,.pdf"
        className="hidden"
        onChange={handleOpenPdfPicked}
      />
      <input
        ref={mergeInputRef}
        type="file"
        accept="application/pdf,.pdf"
        className="hidden"
        onChange={handleMergePicked}
      />

      {/* Row 1: Brand, filename, Undo/Redo, Export */}
      <div className="h-14 px-3 sm:px-4 flex items-center justify-between gap-2 sm:gap-3 border-b border-slate-100">
        <div className="flex items-center gap-2 min-w-0 flex-1">
          <button
            onClick={onGoHome}
            title="Back to home"
            className="w-8.5 h-8.5 rounded-lg bg-blue-600 text-white flex items-center justify-center shrink-0 hover:bg-blue-700 transition cursor-pointer"
          >
            <FileText className="w-4 h-4" />
          </button>
          <button
            onClick={onToggleSidebar}
            title="Toggle page thumbnails"
            className={`w-8.5 h-8.5 rounded-lg flex items-center justify-center shrink-0 transition cursor-pointer ${
              sidebarOpen ? 'bg-slate-100 text-slate-800' : 'text-slate-500 hover:bg-slate-100'
            }`}
          >
            <PanelLeft className="w-4 h-4" />
          </button>
          <input
            type="text"
            value={fileName}
            onChange={(e) => onFileNameChange(e.target.value)}
            title="Output filename (original file is never overwritten)"
            className="h-8.5 text-sm font-semibold text-slate-800 bg-transparent border border-transparent hover:border-slate-200 focus:border-blue-400 focus:bg-white rounded-md px-2 focus:outline-none truncate min-w-0 flex-1 max-w-[140px] sm:max-w-[200px] lg:max-w-[260px]"
          />
          {autoSaveStatus !== 'idle' && (
            <div
              title="Auto-saved locally in browser draft storage — your original PDF file is untouched"
              className="hidden xl:inline-flex items-center gap-1.5 h-7 text-[11px] font-medium px-2.5 rounded-full shrink-0 whitespace-nowrap border border-slate-200/80 bg-slate-50 text-slate-600"
            >
              {autoSaveStatus === 'saving' ? (
                <>
                  <Loader2 className="w-3 h-3 animate-spin text-blue-500" />
                  <span>Auto-saving...</span>
                </>
              ) : autoSaveStatus === 'saved' ? (
                <>
                  <Check className="w-3 h-3 text-emerald-600" />
                  <span className="text-emerald-700">
                    Auto-saved{' '}
                    {lastSavedAt
                      ? new Date(lastSavedAt).toLocaleTimeString([], {
                          hour: '2-digit',
                          minute: '2-digit',
                        })
                      : ''}
                  </span>
                </>
              ) : (
                <span className="text-amber-600">Draft unavailable</span>
              )}
            </div>
          )}
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            onClick={onUndo}
            disabled={!canUndo}
            title="Undo (Ctrl+Z)"
            className="w-8.5 h-8.5 rounded-lg flex items-center justify-center shrink-0 text-slate-600 hover:bg-slate-100 disabled:opacity-35 disabled:hover:bg-transparent transition cursor-pointer"
          >
            <Undo2 className="w-4 h-4" />
          </button>
          <button
            onClick={onRedo}
            disabled={!canRedo}
            title="Redo (Ctrl+Y)"
            className="w-8.5 h-8.5 rounded-lg flex items-center justify-center shrink-0 text-slate-600 hover:bg-slate-100 disabled:opacity-35 disabled:hover:bg-transparent transition cursor-pointer"
          >
            <Redo2 className="w-4 h-4" />
          </button>

          <div className="w-px h-5 bg-slate-200 mx-0.5 hidden sm:block shrink-0" />

          <button
            onClick={() => openPdfInputRef.current?.click()}
            title="Browse and open a new PDF file"
            className="h-8.5 px-2.5 lg:px-3 inline-flex items-center justify-center gap-1.5 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 text-slate-700 hover:bg-slate-100 border border-slate-200 transition cursor-pointer"
          >
            <FolderOpen className="w-3.5 h-3.5 shrink-0" />
            <span className="hidden lg:inline">Open PDF</span>
          </button>

          <button
            onClick={() => mergeInputRef.current?.click()}
            title="Append/Merge another PDF"
            className="h-8.5 px-2.5 lg:px-3 hidden sm:inline-flex items-center justify-center gap-1.5 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 text-slate-700 hover:bg-slate-100 border border-slate-200 transition cursor-pointer"
          >
            <FilePlus className="w-3.5 h-3.5 shrink-0" />
            <span className="hidden lg:inline">Merge PDF</span>
          </button>

          <button
            onClick={onSave}
            disabled={isExporting}
            title="Save edited copy (Ctrl+S) — never overwrites original"
            className="h-8.5 px-2.5 lg:px-3 inline-flex items-center justify-center gap-1.5 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 text-emerald-700 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200/90 disabled:opacity-60 transition cursor-pointer"
          >
            <Save className="w-3.5 h-3.5 shrink-0" />
            <span className="hidden sm:inline">Save</span>
          </button>

          <button
            onClick={onSaveAs}
            disabled={isExporting}
            title="Save As new PDF file (Ctrl+Shift+S)"
            className="h-8.5 px-2.5 lg:px-3 inline-flex items-center justify-center gap-1.5 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 text-slate-700 hover:bg-slate-100 border border-slate-200 disabled:opacity-60 transition cursor-pointer"
          >
            <SaveAll className="w-3.5 h-3.5 shrink-0" />
            <span className="hidden md:inline">Save As</span>
          </button>

          <button
            onClick={onGoHome}
            title="Open another file"
            className="sm:hidden w-8.5 h-8.5 rounded-lg flex items-center justify-center shrink-0 text-slate-600 hover:bg-slate-100 cursor-pointer"
          >
            <Home className="w-4 h-4" />
          </button>

          <button
            onClick={onExport}
            disabled={isExporting}
            title="Export PDF"
            className="h-8.5 px-3 lg:px-4 inline-flex items-center justify-center gap-1.5 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 bg-blue-600 hover:bg-blue-700 active:scale-[0.98] text-white shadow-sm shadow-blue-600/20 disabled:opacity-60 transition cursor-pointer"
          >
            <Download className="w-3.5 h-3.5 shrink-0" />
            <span className="hidden sm:inline">{isExporting ? 'Exporting...' : 'Export'}</span>
          </button>
        </div>
      </div>

      {/* Row 2: Editing Tools */}
      <div className="px-3 py-1.5 flex items-center gap-1 overflow-x-auto border-b border-slate-100">
        {TOOL_BUTTONS.map(({ id, label, icon: Icon, title }) => {
          const active = activeTool === id;
          return (
            <button
              key={id}
              onClick={() => onSelectTool(id)}
              title={title}
              className={`h-8 inline-flex items-center justify-center gap-1.5 px-2 xl:px-2.5 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 transition cursor-pointer ${
                active
                  ? 'bg-blue-50 text-blue-700 ring-1 ring-blue-200'
                  : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
              }`}
            >
              <Icon className="w-3.5 h-3.5 shrink-0" />
              <span>{label}</span>
            </button>
          );
        })}

        <div className="w-px h-5 bg-slate-200 mx-1 shrink-0" />

        <button
          onClick={() => imageInputRef.current?.click()}
          title="Insert PNG or JPG image"
          className="h-8 inline-flex items-center justify-center gap-1.5 px-2 xl:px-2.5 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 text-slate-600 hover:bg-slate-100 hover:text-slate-900 transition cursor-pointer"
        >
          <ImagePlus className="w-3.5 h-3.5 shrink-0" />
          <span>Image</span>
        </button>

        <button
          onClick={onOpenSignatureModal}
          title="Draw or type signature"
          className="h-8 inline-flex items-center justify-center gap-1.5 px-2 xl:px-2.5 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 text-slate-600 hover:bg-slate-100 hover:text-slate-900 transition cursor-pointer"
        >
          <PenTool className="w-3.5 h-3.5 shrink-0" />
          <span>Sign</span>
        </button>
      </div>

      {/* Row 3: Contextual Properties Bar */}
      {(showTextControls || showHighlightControls || showStrokeControls || showWhiteoutControls || selectedAnnotation) && (
        <div className="px-4 py-1.5 bg-slate-50/80 flex items-center gap-3 overflow-x-auto text-xs min-h-[38px]">
          {showTextControls && (
            <>
              <select
                value={currentFontFamily}
                onChange={(e) => {
                  const fontFamily = e.target.value as FontFamilyKey;
                  onUpdateDefaults({ fontFamily });
                  if (selectedAnnotation?.type === 'text') onUpdateSelected({ fontFamily });
                }}
                className="bg-white border border-slate-200 rounded-md px-2 py-1 text-xs font-medium text-slate-700 focus:outline-none focus:border-blue-400"
              >
                <option value="Helvetica">Helvetica (Sans)</option>
                <option value="Times">Times (Serif)</option>
                <option value="Courier">Courier (Mono)</option>
              </select>

              <div className="flex items-center gap-1">
                <span className="text-slate-500">Size</span>
                <input
                  type="number"
                  min={6}
                  max={72}
                  value={currentFontSize}
                  onChange={(e) => {
                    const fontSize = Math.max(6, Math.min(72, Number(e.target.value) || 12));
                    onUpdateDefaults({ fontSize });
                    if (selectedAnnotation?.type === 'text') onUpdateSelected({ fontSize });
                  }}
                  className="w-14 bg-white border border-slate-200 rounded-md px-1.5 py-1 text-xs text-slate-700 focus:outline-none focus:border-blue-400"
                />
              </div>

              <button
                onClick={() => {
                  const bold = !currentBold;
                  onUpdateDefaults({ bold });
                  if (selectedAnnotation?.type === 'text') onUpdateSelected({ bold });
                }}
                className={`p-1.5 rounded-md transition cursor-pointer ${
                  currentBold ? 'bg-blue-100 text-blue-700' : 'text-slate-600 hover:bg-slate-200'
                }`}
                title="Bold"
              >
                <Bold className="w-3.5 h-3.5" />
              </button>
              <button
                onClick={() => {
                  const italic = !currentItalic;
                  onUpdateDefaults({ italic });
                  if (selectedAnnotation?.type === 'text') onUpdateSelected({ italic });
                }}
                className={`p-1.5 rounded-md transition cursor-pointer ${
                  currentItalic ? 'bg-blue-100 text-blue-700' : 'text-slate-600 hover:bg-slate-200'
                }`}
                title="Italic"
              >
                <Italic className="w-3.5 h-3.5" />
              </button>

              <div className="flex items-center gap-1 pl-1">
                {QUICK_COLORS.slice(0, 6).map((c) => (
                  <button
                    key={c}
                    onClick={() => {
                      onUpdateDefaults({ textColor: c });
                      if (selectedAnnotation?.type === 'text') onUpdateSelected({ color: c });
                    }}
                    className={`w-4.5 h-4.5 rounded-full border cursor-pointer transition ${
                      currentTextColor === c ? 'ring-2 ring-blue-500 ring-offset-1 border-white' : 'border-slate-300'
                    }`}
                    style={{ backgroundColor: c }}
                  />
                ))}
              </div>
            </>
          )}

          {showHighlightControls && (
            <div className="flex items-center gap-2">
              <span className="text-slate-500 font-medium">Highlight:</span>
              {HIGHLIGHT_COLORS.map((c) => (
                <button
                  key={c}
                  onClick={() => {
                    onUpdateDefaults({ highlightColor: c });
                    if (selectedAnnotation?.type === 'highlight') onUpdateSelected({ color: c });
                  }}
                  className={`w-5 h-5 rounded-full border cursor-pointer ${
                    currentHighlightColor === c ? 'ring-2 ring-blue-500 ring-offset-1 border-white' : 'border-slate-300'
                  }`}
                  style={{ backgroundColor: c }}
                />
              ))}
            </div>
          )}

          {showWhiteoutControls && (
            <div className="flex items-center gap-2">
              <span className="text-slate-500 font-medium">Cover Color:</span>
              {['#ffffff', '#0f172a', '#f8fafc', '#fef9c3'].map((c) => (
                <button
                  key={c}
                  onClick={() => {
                    onUpdateDefaults({ whiteoutColor: c });
                    if (selectedAnnotation?.type === 'whiteout') onUpdateSelected({ color: c });
                  }}
                  className={`w-5 h-5 rounded-full border cursor-pointer ${
                    currentWhiteoutColor === c ? 'ring-2 ring-blue-500 ring-offset-1 border-white' : 'border-slate-300'
                  }`}
                  style={{ backgroundColor: c }}
                />
              ))}
            </div>
          )}

          {showStrokeControls && (
            <>
              <div className="flex items-center gap-1.5">
                <span className="text-slate-500">Stroke:</span>
                {QUICK_COLORS.slice(0, 6).map((c) => (
                  <button
                    key={c}
                    onClick={() => {
                      onUpdateDefaults({ strokeColor: c });
                      if (selectedAnnotation && 'strokeColor' in selectedAnnotation) {
                        onUpdateSelected({ strokeColor: c } as Partial<Annotation>);
                      }
                    }}
                    className={`w-4.5 h-4.5 rounded-full border cursor-pointer ${
                      currentStrokeColor === c ? 'ring-2 ring-blue-500 ring-offset-1 border-white' : 'border-slate-300'
                    }`}
                    style={{ backgroundColor: c }}
                  />
                ))}
              </div>
              <div className="flex items-center gap-1.5">
                <span className="text-slate-500">Width</span>
                <input
                  type="range"
                  min={1}
                  max={10}
                  value={currentStrokeWidth}
                  onChange={(e) => {
                    const strokeWidth = Number(e.target.value);
                    onUpdateDefaults({ strokeWidth });
                    if (selectedAnnotation && 'strokeWidth' in selectedAnnotation) {
                      onUpdateSelected({ strokeWidth } as Partial<Annotation>);
                    }
                  }}
                  className="w-20 accent-blue-600"
                />
                <span className="text-slate-600 w-4">{currentStrokeWidth}</span>
              </div>
              {(activeTool === 'rect' ||
                activeTool === 'circle' ||
                selectedAnnotation?.type === 'rect' ||
                selectedAnnotation?.type === 'circle') && (
                <button
                  onClick={() => {
                    const fillColor = currentFillColor === 'transparent' ? '#dbeafe' : 'transparent';
                    onUpdateDefaults({ fillColor });
                    if (selectedAnnotation && 'fillColor' in selectedAnnotation) {
                      onUpdateSelected({ fillColor } as Partial<Annotation>);
                    }
                  }}
                  className={`px-2 py-1 rounded-md border text-[11px] font-medium cursor-pointer ${
                    currentFillColor !== 'transparent'
                      ? 'bg-blue-100 border-blue-300 text-blue-700'
                      : 'bg-white border-slate-200 text-slate-600'
                  }`}
                >
                  {currentFillColor !== 'transparent' ? 'Filled' : 'No Fill'}
                </button>
              )}
            </>
          )}

          {selectedAnnotation && (
            <div className="ml-auto flex items-center gap-1.5 pl-3 border-l border-slate-200">
              <button
                onClick={onDuplicateSelected}
                title="Duplicate selected"
                className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-slate-600 hover:bg-slate-200 cursor-pointer"
              >
                <Copy className="w-3.5 h-3.5" />
                <span>Duplicate</span>
              </button>
              <button
                onClick={onDeleteSelected}
                title="Delete selected (Delete)"
                className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-red-600 hover:bg-red-100 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Delete</span>
              </button>
            </div>
          )}

          {!selectedAnnotation && activeTool === 'edit-text' && (
            <span className="ml-auto text-[11px] text-blue-700 font-medium whitespace-nowrap">
              Click any dashed text line on the PDF to edit it in place
            </span>
          )}
        </div>
      )}
    </header>
  );
};
