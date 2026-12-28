import React, { useEffect, useRef, useState } from 'react';
import type * as pdfjsLib from 'pdfjs-dist';
import { RotateCw, Copy, Trash2, Plus, GripVertical } from 'lucide-react';
import type { PageItem } from '../types/editor';

interface ThumbnailCanvasProps {
  page: PageItem;
  pdfjsDoc?: pdfjsLib.PDFDocumentProxy;
}

const ThumbnailCanvas: React.FC<ThumbnailCanvasProps> = ({ page, pdfjsDoc }) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    let cancelled = false;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const thumbW = 128;
    const scale = thumbW / page.width;
    const thumbH = Math.round(page.height * scale);
    canvas.width = thumbW;
    canvas.height = thumbH;

    if (page.isBlank || !pdfjsDoc || page.sourcePageIndex < 0) {
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, thumbW, thumbH);
      return;
    }

    let renderTask: pdfjsLib.RenderTask | null = null;
    (async () => {
      try {
        const pdfPage = await pdfjsDoc.getPage(page.sourcePageIndex + 1);
        if (cancelled) return;
        const totalRotation = (pdfPage.rotate + page.extraRotation) % 360;
        const viewport = pdfPage.getViewport({ scale, rotation: totalRotation });
        canvas.width = viewport.width;
        canvas.height = viewport.height;
        renderTask = pdfPage.render({ canvasContext: ctx, viewport });
        await renderTask.promise;
      } catch {
        // Ignore cancelled renders
      }
    })();

    return () => {
      cancelled = true;
      renderTask?.cancel();
    };
  }, [page, pdfjsDoc]);

  return (
    <canvas
      ref={canvasRef}
      className="w-full h-auto block rounded-xs bg-white border border-slate-200"
    />
  );
};

interface PageSidebarProps {
  pages: PageItem[];
  activePageId: string;
  pdfjsDocs: Map<number, pdfjsLib.PDFDocumentProxy>;
  onSelectPage: (pageId: string) => void;
  onRotatePage: (pageId: string) => void;
  onDuplicatePage: (pageId: string) => void;
  onDeletePage: (pageId: string) => void;
  onAddBlankPage: () => void;
  onReorderPages: (fromIndex: number, toIndex: number) => void;
}

export const PageSidebar: React.FC<PageSidebarProps> = ({
  pages,
  activePageId,
  pdfjsDocs,
  onSelectPage,
  onRotatePage,
  onDuplicatePage,
  onDeletePage,
  onAddBlankPage,
  onReorderPages,
}) => {
  const [dragIndex, setDragIndex] = useState<number | null>(null);
  const [overIndex, setOverIndex] = useState<number | null>(null);

  return (
    <aside className="w-48 shrink-0 bg-white border-r border-slate-200/80 flex flex-col select-none">
      <div className="px-3 py-2.5 border-b border-slate-100 flex items-center justify-between">
        <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
          Pages ({pages.length})
        </span>
        <button
          onClick={onAddBlankPage}
          title="Add blank page"
          className="p-1 rounded-md text-slate-500 hover:text-blue-600 hover:bg-blue-50 transition cursor-pointer"
        >
          <Plus className="w-4 h-4" />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto p-3 space-y-3">
        {pages.map((page, index) => {
          const isActive = page.id === activePageId;
          const isDropTarget = overIndex === index && dragIndex !== null && dragIndex !== index;

          return (
            <div
              key={page.id}
              draggable
              onDragStart={() => setDragIndex(index)}
              onDragOver={(e) => {
                e.preventDefault();
                setOverIndex(index);
              }}
              onDragLeave={() => setOverIndex(null)}
              onDrop={(e) => {
                e.preventDefault();
                if (dragIndex !== null && dragIndex !== index) {
                  onReorderPages(dragIndex, index);
                }
                setDragIndex(null);
                setOverIndex(null);
              }}
              onDragEnd={() => {
                setDragIndex(null);
                setOverIndex(null);
              }}
              onClick={() => onSelectPage(page.id)}
              className={`group relative rounded-lg p-1.5 cursor-pointer transition border-2 ${
                isDropTarget
                  ? 'border-blue-500 border-dashed bg-blue-50/40'
                  : isActive
                  ? 'border-blue-600 bg-blue-50/40 shadow-xs'
                  : 'border-transparent hover:border-slate-200 hover:bg-slate-50'
              }`}
            >
              <div className="relative overflow-hidden rounded-xs shadow-xs">
                <ThumbnailCanvas page={page} pdfjsDoc={pdfjsDocs.get(page.sourceDocIndex)} />
                <div className="absolute top-1 left-1 opacity-0 group-hover:opacity-100 transition bg-slate-900/60 text-white rounded p-0.5 cursor-grab">
                  <GripVertical className="w-3 h-3" />
                </div>
              </div>

              <div className="mt-1.5 flex items-center justify-between px-0.5">
                <span className={`text-[11px] font-semibold ${isActive ? 'text-blue-700' : 'text-slate-500'}`}>
                  {index + 1}
                </span>
                <div
                  className="flex items-center gap-0.5 opacity-0 group-hover:opacity-100 transition"
                  onClick={(e) => e.stopPropagation()}
                >
                  <button
                    onClick={() => onRotatePage(page.id)}
                    title="Rotate 90°"
                    className="p-1 rounded hover:bg-slate-200 text-slate-600 cursor-pointer"
                  >
                    <RotateCw className="w-3 h-3" />
                  </button>
                  <button
                    onClick={() => onDuplicatePage(page.id)}
                    title="Duplicate page"
                    className="p-1 rounded hover:bg-slate-200 text-slate-600 cursor-pointer"
                  >
                    <Copy className="w-3 h-3" />
                  </button>
                  <button
                    onClick={() => onDeletePage(page.id)}
                    disabled={pages.length <= 1}
                    title="Delete page"
                    className="p-1 rounded hover:bg-red-100 text-slate-600 hover:text-red-600 disabled:opacity-30 cursor-pointer"
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </aside>
  );
};
