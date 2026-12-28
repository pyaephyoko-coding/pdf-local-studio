import React, { useEffect, useRef, useState } from 'react';
import type * as pdfjsLib from 'pdfjs-dist';
import type {
  Annotation,
  ExtractedTextSpan,
  PageItem,
  TextAnnotation,
  ToolDefaults,
  ToolMode,
} from '../types/editor';
import { extractTextSpansFromPage } from '../lib/pdfEngine';
import { uid } from '../lib/id';

interface PdfPageCanvasProps {
  page: PageItem;
  pageNumber: number;
  pdfjsDoc?: pdfjsLib.PDFDocumentProxy;
  zoom: number;
  activeTool: ToolMode;
  defaults: ToolDefaults;
  annotations: Annotation[];
  selectedId: string | null;
  editingTextId: string | null;
  onSelectAnnotation: (id: string | null) => void;
  onStartEditText: (id: string | null) => void;
  onAddAnnotation: (ann: Annotation) => void;
  onUpdateAnnotation: (id: string, patch: Partial<Annotation>, recordHistory?: boolean) => void;
  onSwitchToSelect: () => void;
  onVisible?: (pageId: string) => void;
}

type DragState =
  | { kind: 'none' }
  | { kind: 'create-box'; startX: number; startY: number; curX: number; curY: number }
  | { kind: 'draw'; points: Array<{ x: number; y: number }> }
  | {
      kind: 'move';
      id: string;
      startX: number;
      startY: number;
      origX: number;
      origY: number;
      origX2?: number;
      origY2?: number;
      origPoints?: Array<{ x: number; y: number }>;
      isText?: boolean;
      wasSelected?: boolean;
      hasMoved?: boolean;
    }
  | {
      kind: 'resize';
      id: string;
      startX: number;
      startY: number;
      origX: number;
      origY: number;
      origW: number;
      origH: number;
    };

const MYANMAR_TEXT_RE = /[\u1000-\u109F\uAA60-\uAA7F\uA9E0-\uA9FF]/;

function fontFamilyCss(family: string, text?: string): string {
  const myanmarFallbacks = '"Pyidaungsu", "Padauk", "Noto Sans Myanmar", "Myanmar Text"';
  const hasMyanmar = text ? MYANMAR_TEXT_RE.test(text) : false;
  if (hasMyanmar) {
    if (family === 'Times') return `${myanmarFallbacks}, "Times New Roman", Times, Georgia, serif`;
    if (family === 'Courier') return `${myanmarFallbacks}, "Courier New", Courier, monospace`;
    return `${myanmarFallbacks}, Helvetica, Arial, Inter, sans-serif`;
  }
  if (family === 'Times') return `"Times New Roman", Times, Georgia, ${myanmarFallbacks}, serif`;
  if (family === 'Courier') return `"Courier New", Courier, ${myanmarFallbacks}, monospace`;
  return `Helvetica, Arial, Inter, ${myanmarFallbacks}, sans-serif`;
}

function sampleCanvasBackground(
  canvas: HTMLCanvasElement | null,
  x: number,
  y: number,
  width: number,
  height: number,
  zoom: number
): string {
  if (!canvas) return '#ffffff';
  const ctx = canvas.getContext('2d');
  if (!ctx) return '#ffffff';

  const scaleX = canvas.width / Math.max(1, canvas.clientWidth || canvas.width);
  const scaleY = canvas.height / Math.max(1, canvas.clientHeight || canvas.height);

  const px = (ux: number) => Math.max(0, Math.min(canvas.width - 1, Math.round(ux * zoom * scaleX)));
  const py = (uy: number) => Math.max(0, Math.min(canvas.height - 1, Math.round(uy * zoom * scaleY)));

  // Sample pixels just outside the text box edges (top/bottom/left/right margins)
  const samples: Array<[number, number, number]> = [];
  const sampleCoords: Array<[number, number]> = [
    [px(x - 3), py(y + height / 2)],
    [px(x + width + 3), py(y + height / 2)],
    [px(x + width * 0.2), py(y - 3)],
    [px(x + width * 0.5), py(y - 3)],
    [px(x + width * 0.8), py(y - 3)],
    [px(x + width * 0.2), py(y + height + 3)],
    [px(x + width * 0.5), py(y + height + 3)],
    [px(x + width * 0.8), py(y + height + 3)],
  ];

  for (const [sx, sy] of sampleCoords) {
    try {
      const data = ctx.getImageData(sx, sy, 1, 1).data;
      if (data[3] > 200) samples.push([data[0], data[1], data[2]]);
    } catch {
      // Ignore out-of-bounds
    }
  }

  if (samples.length === 0) return '#ffffff';
  // Use median per channel so stray edge ink never skews the sampled page background
  const r = samples.map((s) => s[0]).sort((a, b) => a - b)[Math.floor(samples.length / 2)];
  const g = samples.map((s) => s[1]).sort((a, b) => a - b)[Math.floor(samples.length / 2)];
  const b = samples.map((s) => s[2]).sort((a, b) => a - b)[Math.floor(samples.length / 2)];
  const toHex = (n: number) => n.toString(16).padStart(2, '0');
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
}

function sampleCanvasTextColor(
  canvas: HTMLCanvasElement | null,
  x: number,
  y: number,
  width: number,
  height: number,
  zoom: number,
  bgHex: string
): string {
  if (!canvas) return '#0f172a';
  const ctx = canvas.getContext('2d');
  if (!ctx) return '#0f172a';

  const bgR = parseInt(bgHex.slice(1, 3), 16) || 255;
  const bgG = parseInt(bgHex.slice(3, 5), 16) || 255;
  const bgB = parseInt(bgHex.slice(5, 7), 16) || 255;

  const scaleX = canvas.width / Math.max(1, canvas.clientWidth || canvas.width);
  const scaleY = canvas.height / Math.max(1, canvas.clientHeight || canvas.height);

  try {
    const startX = Math.max(0, Math.round(x * zoom * scaleX));
    const startY = Math.max(0, Math.round(y * zoom * scaleY));
    const w = Math.max(1, Math.min(canvas.width - startX, Math.round(width * zoom * scaleX)));
    const h = Math.max(1, Math.min(canvas.height - startY, Math.round(height * zoom * scaleY)));
    const img = ctx.getImageData(startX, startY, w, h).data;

    let bestDist = 0;
    let bestR = 15;
    let bestG = 23;
    let bestB = 42;
    const step = Math.max(1, Math.floor((w * h) / 400));
    for (let i = 0; i < w * h; i += step) {
      const r = img[i * 4];
      const g = img[i * 4 + 1];
      const b = img[i * 4 + 2];
      const dist = Math.hypot(r - bgR, g - bgG, b - bgB);
      if (dist > bestDist) {
        bestDist = dist;
        bestR = r;
        bestG = g;
        bestB = b;
      }
    }
    if (bestDist < 40) return '#0f172a';
    const toHex = (n: number) => n.toString(16).padStart(2, '0');
    return `#${toHex(bestR)}${toHex(bestG)}${toHex(bestB)}`;
  } catch {
    return '#0f172a';
  }
}

export const PdfPageCanvas: React.FC<PdfPageCanvasProps> = ({
  page,
  pageNumber,
  pdfjsDoc,
  zoom,
  activeTool,
  defaults,
  annotations,
  selectedId,
  editingTextId,
  onSelectAnnotation,
  onStartEditText,
  onAddAnnotation,
  onUpdateAnnotation,
  onSwitchToSelect,
  onVisible,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [textSpans, setTextSpans] = useState<ExtractedTextSpan[]>([]);
  const [drag, setDrag] = useState<DragState>({ kind: 'none' });
  const dragMovedRef = useRef(false);

  const displayW = Math.round(page.width * zoom);
  const displayH = Math.round(page.height * zoom);

  // Observe visibility to sync active page thumbnail
  useEffect(() => {
    if (!onVisible || !containerRef.current) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) onVisible(page.id);
      },
      { threshold: 0.45 }
    );
    observer.observe(containerRef.current);
    return () => observer.disconnect();
  }, [page.id, onVisible]);

  // Render PDF page onto crisp high-DPI canvas
  useEffect(() => {
    let cancelled = false;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.max(1, Math.round(displayW * dpr));
    canvas.height = Math.max(1, Math.round(displayH * dpr));
    canvas.style.width = `${displayW}px`;
    canvas.style.height = `${displayH}px`;

    if (page.isBlank || !pdfjsDoc || page.sourcePageIndex < 0) {
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, displayW, displayH);
      return;
    }

    let renderTask: pdfjsLib.RenderTask | null = null;
    (async () => {
      try {
        const pdfPage = await pdfjsDoc.getPage(page.sourcePageIndex + 1);
        if (cancelled) return;
        const totalRotation = (pdfPage.rotate + page.extraRotation) % 360;
        const viewport = pdfPage.getViewport({ scale: zoom * dpr, rotation: totalRotation });
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        renderTask = pdfPage.render({ canvasContext: ctx, viewport });
        await renderTask.promise;
      } catch {
        // Ignore cancelled render
      }
    })();

    return () => {
      cancelled = true;
      renderTask?.cancel();
    };
  }, [page, pdfjsDoc, zoom, displayW, displayH]);

  // Extract existing text blocks when in edit-text mode
  useEffect(() => {
    if (activeTool !== 'edit-text' || page.isBlank || !pdfjsDoc || page.sourcePageIndex < 0) {
      return;
    }
    let cancelled = false;
    (async () => {
      try {
        const spans = await extractTextSpansFromPage(pdfjsDoc, page.sourcePageIndex, page.extraRotation);
        if (!cancelled) setTextSpans(spans);
      } catch {
        if (!cancelled) setTextSpans([]);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [activeTool, page, pdfjsDoc]);

  const toPageCoords = (e: React.PointerEvent) => {
    const rect = containerRef.current!.getBoundingClientRect();
    return {
      x: Math.max(0, Math.min(page.width, (e.clientX - rect.left) / zoom)),
      y: Math.max(0, Math.min(page.height, (e.clientY - rect.top) / zoom)),
    };
  };

  const handleSurfacePointerDown = (e: React.PointerEvent) => {
    if (e.button !== 0) return;
    if (editingTextId) {
      onStartEditText(null);
      onSelectAnnotation(null);
      return;
    }

    const pt = toPageCoords(e);

    if (activeTool === 'select' || activeTool === 'edit-text') {
      onSelectAnnotation(null);
      return;
    }

    if (activeTool === 'add-text') {
      const id = uid('txt');
      const newText: TextAnnotation = {
        id,
        pageId: page.id,
        type: 'text',
        x: pt.x,
        y: pt.y,
        width: 190,
        height: Math.max(24, defaults.fontSize * 1.6),
        text: 'Type here',
        fontSize: defaults.fontSize,
        fontFamily: defaults.fontFamily,
        color: defaults.textColor,
        bold: defaults.bold,
        italic: defaults.italic,
        align: 'left',
      };
      onAddAnnotation(newText);
      onSelectAnnotation(id);
      onStartEditText(id);
      onSwitchToSelect();
      return;
    }

    if (activeTool === 'draw') {
      e.currentTarget.setPointerCapture(e.pointerId);
      setDrag({ kind: 'draw', points: [pt] });
      return;
    }

    if (
      activeTool === 'highlight' ||
      activeTool === 'whiteout' ||
      activeTool === 'rect' ||
      activeTool === 'circle' ||
      activeTool === 'line' ||
      activeTool === 'arrow'
    ) {
      e.currentTarget.setPointerCapture(e.pointerId);
      setDrag({ kind: 'create-box', startX: pt.x, startY: pt.y, curX: pt.x, curY: pt.y });
    }
  };

  const handleSurfacePointerMove = (e: React.PointerEvent) => {
    if (drag.kind === 'none') return;
    const pt = toPageCoords(e);

    if (drag.kind === 'create-box') {
      setDrag({ ...drag, curX: pt.x, curY: pt.y });
    } else if (drag.kind === 'draw') {
      const last = drag.points[drag.points.length - 1];
      if (Math.hypot(pt.x - last.x, pt.y - last.y) >= 1.5) {
        setDrag({ kind: 'draw', points: [...drag.points, pt] });
      }
    } else if (drag.kind === 'move') {
      const dx = pt.x - drag.startX;
      const dy = pt.y - drag.startY;
      if (!dragMovedRef.current && Math.hypot(dx, dy) > 3) {
        dragMovedRef.current = true;
      }
      if (!dragMovedRef.current) return;
      if (drag.origPoints) {
        onUpdateAnnotation(
          drag.id,
          { points: drag.origPoints.map((p) => ({ x: p.x + dx, y: p.y + dy })) },
          false
        );
      } else if (drag.origX2 !== undefined && drag.origY2 !== undefined) {
        onUpdateAnnotation(
          drag.id,
          {
            x: drag.origX + dx,
            y: drag.origY + dy,
            x2: drag.origX2 + dx,
            y2: drag.origY2 + dy,
          },
          false
        );
      } else {
        onUpdateAnnotation(drag.id, { x: drag.origX + dx, y: drag.origY + dy }, false);
      }
    } else if (drag.kind === 'resize') {
      const dx = pt.x - drag.startX;
      const dy = pt.y - drag.startY;
      const width = Math.max(20, drag.origW + dx);
      const height = Math.max(14, drag.origH + dy);
      onUpdateAnnotation(drag.id, { width, height }, false);
    }
  };

  const handleSurfacePointerUp = () => {
    if (drag.kind === 'create-box') {
      const x = Math.min(drag.startX, drag.curX);
      const y = Math.min(drag.startY, drag.curY);
      const width = Math.abs(drag.curX - drag.startX);
      const height = Math.abs(drag.curY - drag.startY);

      if (width > 4 || height > 4) {
        const id = uid('ann');
        if (activeTool === 'highlight') {
          onAddAnnotation({
            id,
            pageId: page.id,
            type: 'highlight',
            x,
            y,
            width: Math.max(10, width),
            height: Math.max(10, height),
            color: defaults.highlightColor,
            opacity: 0.38,
          });
        } else if (activeTool === 'whiteout') {
          onAddAnnotation({
            id,
            pageId: page.id,
            type: 'whiteout',
            x,
            y,
            width: Math.max(10, width),
            height: Math.max(10, height),
            color: defaults.whiteoutColor,
          });
        } else if (activeTool === 'rect' || activeTool === 'circle') {
          onAddAnnotation({
            id,
            pageId: page.id,
            type: activeTool,
            x,
            y,
            width: Math.max(12, width),
            height: Math.max(12, height),
            strokeColor: defaults.strokeColor,
            fillColor: defaults.fillColor,
            strokeWidth: defaults.strokeWidth,
          });
        } else if (activeTool === 'line' || activeTool === 'arrow') {
          onAddAnnotation({
            id,
            pageId: page.id,
            type: activeTool,
            x: drag.startX,
            y: drag.startY,
            x2: drag.curX,
            y2: drag.curY,
            width,
            height,
            strokeColor: defaults.strokeColor,
            fillColor: 'transparent',
            strokeWidth: defaults.strokeWidth,
          });
        }
        onSelectAnnotation(id);
      }
    } else if (drag.kind === 'draw' && drag.points.length >= 2) {
      const id = uid('ink');
      onAddAnnotation({
        id,
        pageId: page.id,
        type: 'draw',
        points: drag.points,
        strokeColor: defaults.strokeColor,
        strokeWidth: defaults.strokeWidth,
      });
    } else if (drag.kind === 'move' && drag.isText && !dragMovedRef.current && (drag.wasSelected || activeTool === 'edit-text')) {
      // Single click (no drag) on an already-selected text box — or any text box in Edit Text mode —
      // immediately opens the typing cursor so editing again feels effortless.
      onSelectAnnotation(drag.id);
      onStartEditText(drag.id);
    }
    dragMovedRef.current = false;
    setDrag({ kind: 'none' });
  };

  const handleClickExistingText = (span: ExtractedTextSpan) => {
    // Never create a duplicate replacement box on top of an already-edited line:
    // if one overlaps this span, just focus and edit the existing one.
    const existing = annotations.find((ann) => {
      if (ann.type !== 'text' || !ann.isReplacement) return false;
      const overlapX = Math.max(0, Math.min(ann.x + ann.width, span.x + span.width) - Math.max(ann.x, span.x));
      const overlapY = Math.max(0, Math.min(ann.y + ann.height, span.y + span.height) - Math.max(ann.y, span.y));
      const spanArea = Math.max(1, span.width * span.height);
      return (overlapX * overlapY) / spanArea > 0.35;
    });
    if (existing) {
      onSelectAnnotation(existing.id);
      onStartEditText(existing.id);
      onSwitchToSelect();
      return;
    }

    const id = uid('edit');
    const isMyanmar = MYANMAR_TEXT_RE.test(span.text);
    const cleanedText = span.text.replace(
      /[\t ]+([\u102B-\u103E\u1056-\u1059\u105E-\u1060\u1062-\u1064\u1067-\u106D\u1071-\u1074\u1082-\u108D\u108F\u109A-\u109D\uA9E5\uAA7C])/g,
      '$1'
    );
    // Sample the exact page background color & ink color so edits blend right into the PDF
    const sampledBg = sampleCanvasBackground(
      canvasRef.current,
      span.x,
      span.y,
      span.width,
      span.height,
      zoom
    );
    const sampledColor = sampleCanvasTextColor(
      canvasRef.current,
      span.x,
      span.y,
      span.width,
      span.height,
      zoom,
      sampledBg
    );
    // Slightly expand the replacement box over the original glyph bbox so the previous text
    // is completely covered in place (no double/ghost text) and the fallback font never wraps.
    const padX = 4;
    const padTop = Math.round(span.fontSize * 0.14);
    const padBottom = Math.round(span.fontSize * (isMyanmar ? 0.24 : 0.16));
    const replacement: TextAnnotation = {
      id,
      pageId: page.id,
      type: 'text',
      x: Math.max(0, span.x - padX),
      y: Math.max(0, span.y - padTop),
      width: Math.min(page.width - Math.max(0, span.x - padX), Math.max(span.width + span.fontSize * 1.6, 60)),
      height: Math.max(span.height + padTop + padBottom, span.fontSize * (isMyanmar ? 1.55 : 1.35)),
      text: cleanedText,
      fontSize: span.fontSize,
      fontFamily: span.fontFamily,
      color: sampledColor,
      bold: span.bold,
      italic: span.italic,
      align: 'left',
      backgroundColor: sampledBg,
      isReplacement: true,
    };
    onAddAnnotation(replacement);
    onSelectAnnotation(id);
    onStartEditText(id);
    onSwitchToSelect();
  };

  const startMove = (e: React.PointerEvent, ann: Annotation) => {
    if (activeTool !== 'select' && activeTool !== 'edit-text') return;
    e.stopPropagation();
    const pt = toPageCoords(e);
    const wasSelected = ann.id === selectedId;
    dragMovedRef.current = false;
    onSelectAnnotation(ann.id);
    if (ann.type === 'draw') {
      setDrag({
        kind: 'move',
        id: ann.id,
        startX: pt.x,
        startY: pt.y,
        origX: 0,
        origY: 0,
        origPoints: ann.points.map((p) => ({ ...p })),
        hasMoved: false,
      });
    } else if (ann.type === 'line' || ann.type === 'arrow') {
      setDrag({
        kind: 'move',
        id: ann.id,
        startX: pt.x,
        startY: pt.y,
        origX: ann.x,
        origY: ann.y,
        origX2: ann.x2 ?? ann.x + ann.width,
        origY2: ann.y2 ?? ann.y + ann.height,
        hasMoved: false,
      });
    } else {
      setDrag({
        kind: 'move',
        id: ann.id,
        startX: pt.x,
        startY: pt.y,
        origX: ann.x,
        origY: ann.y,
        isText: ann.type === 'text',
        wasSelected,
        hasMoved: false,
      });
    }
  };

  const startResize = (e: React.PointerEvent, ann: Annotation) => {
    if (ann.type === 'draw' || ann.type === 'line' || ann.type === 'arrow') return;
    e.stopPropagation();
    const pt = toPageCoords(e);
    setDrag({
      kind: 'resize',
      id: ann.id,
      startX: pt.x,
      startY: pt.y,
      origX: ann.x,
      origY: ann.y,
      origW: ann.width,
      origH: ann.height,
    });
    containerRef.current?.setPointerCapture(e.pointerId);
  };

  const cursorClass =
    activeTool === 'select'
      ? 'cursor-default'
      : activeTool === 'add-text'
      ? 'cursor-text'
      : activeTool === 'edit-text'
      ? 'cursor-default'
      : 'cursor-crosshair';

  return (
    <div className="flex flex-col items-center">
      <div
        ref={containerRef}
        id={`pdf-page-${page.id}`}
        onPointerDown={handleSurfacePointerDown}
        onPointerMove={handleSurfacePointerMove}
        onPointerUp={handleSurfacePointerUp}
        style={{ width: displayW, height: displayH }}
        className={`relative bg-white shadow-[0_4px_24px_rgba(15,23,42,0.12)] ring-1 ring-slate-200/80 overflow-hidden select-none touch-none ${cursorClass}`}
      >
        {/* Base PDF Canvas */}
        <canvas ref={canvasRef} className="block w-full h-full pointer-events-none" />

        {/* SVG Overlay for Draw, Line, Arrow, Shapes & Previews */}
        <svg
          width={displayW}
          height={displayH}
          viewBox={`0 0 ${page.width} ${page.height}`}
          className="absolute inset-0 pointer-events-none"
        >
          <defs>
            {annotations
              .filter((a) => a.type === 'arrow')
              .map((a) => (
                <marker
                  key={`arrow-${a.id}`}
                  id={`arrow-${a.id}`}
                  markerWidth="8"
                  markerHeight="8"
                  refX="6"
                  refY="4"
                  orient="auto"
                >
                  <path
                    d="M0,0 L8,4 L0,8 Z"
                    fill={'strokeColor' in a ? a.strokeColor : '#2563eb'}
                  />
                </marker>
              ))}
          </defs>

          {annotations.map((ann) => {
            if (ann.type === 'draw') {
              const d = ann.points
                .map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x} ${p.y}`)
                .join(' ');
              return (
                <path
                  key={ann.id}
                  d={d}
                  fill="none"
                  stroke={ann.strokeColor}
                  strokeWidth={ann.strokeWidth}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  className={activeTool === 'select' ? 'pointer-events-stroke cursor-move' : ''}
                  onPointerDown={(e) => startMove(e, ann)}
                />
              );
            }
            if (ann.type === 'line' || ann.type === 'arrow') {
              return (
                <line
                  key={ann.id}
                  x1={ann.x}
                  y1={ann.y}
                  x2={ann.x2 ?? ann.x + ann.width}
                  y2={ann.y2 ?? ann.y + ann.height}
                  stroke={ann.strokeColor}
                  strokeWidth={ann.strokeWidth}
                  strokeLinecap="round"
                  markerEnd={ann.type === 'arrow' ? `url(#arrow-${ann.id})` : undefined}
                  className={activeTool === 'select' ? 'pointer-events-stroke cursor-move' : ''}
                  onPointerDown={(e) => startMove(e, ann)}
                />
              );
            }
            return null;
          })}

          {/* Live drawing preview */}
          {drag.kind === 'draw' && drag.points.length > 1 && (
            <path
              d={drag.points.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x} ${p.y}`).join(' ')}
              fill="none"
              stroke={defaults.strokeColor}
              strokeWidth={defaults.strokeWidth}
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          )}

          {/* Live line/arrow preview */}
          {drag.kind === 'create-box' && (activeTool === 'line' || activeTool === 'arrow') && (
            <line
              x1={drag.startX}
              y1={drag.startY}
              x2={drag.curX}
              y2={drag.curY}
              stroke={defaults.strokeColor}
              strokeWidth={defaults.strokeWidth}
              strokeDasharray="4 3"
            />
          )}
        </svg>

        {/* Edit-Text Detection Overlay (Smallpdf edit-content experience) */}
        {activeTool === 'edit-text' &&
          textSpans
            .filter((span) => {
              // Hide hover box for any line that already has a replacement edit box
              return !annotations.some((ann) => {
                if (ann.type !== 'text' || !ann.isReplacement) return false;
                const overlapX = Math.max(0, Math.min(ann.x + ann.width, span.x + span.width) - Math.max(ann.x, span.x));
                const overlapY = Math.max(0, Math.min(ann.y + ann.height, span.y + span.height) - Math.max(ann.y, span.y));
                return (overlapX * overlapY) / Math.max(1, span.width * span.height) > 0.35;
              });
            })
            .map((span) => (
              <div
                key={span.id}
                onClick={(e) => {
                  e.stopPropagation();
                  handleClickExistingText(span);
                }}
                title="Click to edit this text"
                style={{
                  left: span.x * zoom - 2,
                  top: span.y * zoom - 1,
                  width: span.width * zoom + 4,
                  height: span.height * zoom + 2,
                }}
                className="absolute border border-dashed border-blue-400/70 bg-blue-500/[0.04] hover:bg-blue-500/15 hover:border-blue-600 rounded-[2px] cursor-text transition-colors z-10"
              />
            ))}

        {/* HTML Annotation Layer (Text, Highlight, Whiteout, Rect, Circle, Image, Signature) */}
        {annotations.map((ann) => {
          if (ann.type === 'draw' || ann.type === 'line' || ann.type === 'arrow') return null;
          const isSelected = ann.id === selectedId;
          const isEditing = ann.id === editingTextId;

          const baseStyle: React.CSSProperties = {
            left: ann.x * zoom,
            top: ann.y * zoom,
            width: ann.width * zoom,
            height: ann.height * zoom,
          };

          if (ann.type === 'highlight') {
            return (
              <div
                key={ann.id}
                onPointerDown={(e) => startMove(e, ann)}
                style={{
                  ...baseStyle,
                  backgroundColor: ann.color,
                  opacity: ann.opacity ?? 0.38,
                }}
                className={`absolute mix-blend-multiply ${
                  activeTool === 'select' ? 'cursor-move' : 'pointer-events-none'
                } ${isSelected ? 'ring-2 ring-blue-500' : ''}`}
              >
                {isSelected && (
                  <div
                    onPointerDown={(e) => startResize(e, ann)}
                    className="absolute -right-1.5 -bottom-1.5 w-3 h-3 bg-white border-2 border-blue-600 rounded-xs cursor-nwse-resize"
                  />
                )}
              </div>
            );
          }

          if (ann.type === 'whiteout') {
            return (
              <div
                key={ann.id}
                onPointerDown={(e) => startMove(e, ann)}
                style={{ ...baseStyle, backgroundColor: ann.color }}
                className={`absolute ${
                  activeTool === 'select' ? 'cursor-move' : 'pointer-events-none'
                } ${isSelected ? 'ring-2 ring-blue-500' : 'ring-1 ring-slate-200/70'}`}
              >
                {isSelected && (
                  <div
                    onPointerDown={(e) => startResize(e, ann)}
                    className="absolute -right-1.5 -bottom-1.5 w-3 h-3 bg-white border-2 border-blue-600 rounded-xs cursor-nwse-resize"
                  />
                )}
              </div>
            );
          }

          if (ann.type === 'rect' || ann.type === 'circle') {
            return (
              <div
                key={ann.id}
                onPointerDown={(e) => startMove(e, ann)}
                style={{
                  ...baseStyle,
                  border: `${ann.strokeWidth * zoom}px solid ${ann.strokeColor}`,
                  backgroundColor: ann.fillColor === 'transparent' ? 'transparent' : ann.fillColor,
                  borderRadius: ann.type === 'circle' ? '9999px' : '2px',
                }}
                className={`absolute ${
                  activeTool === 'select' ? 'cursor-move' : 'pointer-events-none'
                } ${isSelected ? 'ring-2 ring-blue-500 ring-offset-1' : ''}`}
              >
                {isSelected && (
                  <div
                    onPointerDown={(e) => startResize(e, ann)}
                    className="absolute -right-2 -bottom-2 w-3.5 h-3.5 bg-white border-2 border-blue-600 rounded-xs cursor-nwse-resize"
                  />
                )}
              </div>
            );
          }

          if (ann.type === 'image' || ann.type === 'signature') {
            return (
              <div
                key={ann.id}
                onPointerDown={(e) => startMove(e, ann)}
                style={baseStyle}
                className={`absolute ${
                  activeTool === 'select' ? 'cursor-move' : 'pointer-events-none'
                } ${isSelected ? 'ring-2 ring-blue-500 ring-offset-1' : ''}`}
              >
                <img
                  src={ann.dataUrl}
                  alt={ann.type}
                  draggable={false}
                  className="w-full h-full object-contain pointer-events-none"
                />
                {isSelected && (
                  <div
                    onPointerDown={(e) => startResize(e, ann)}
                    className="absolute -right-1.5 -bottom-1.5 w-3.5 h-3.5 bg-white border-2 border-blue-600 rounded-xs cursor-nwse-resize"
                  />
                )}
              </div>
            );
          }

          if (ann.type === 'text') {
            const isMyanmar = MYANMAR_TEXT_RE.test(ann.text);
            const isSingleLine = Boolean(ann.isReplacement && !ann.text.includes('\n'));
            const maxRightW = Math.max(40, (page.width - ann.x - 4) * zoom);
            return (
              <div
                key={ann.id}
                onPointerDown={(e) => {
                  if (isEditing) {
                    e.stopPropagation();
                    return;
                  }
                  startMove(e, ann);
                }}
                onDoubleClick={(e) => {
                  e.stopPropagation();
                  onSelectAnnotation(ann.id);
                  onStartEditText(ann.id);
                }}
                style={{
                  left: ann.x * zoom,
                  top: ann.y * zoom,
                  width: isSingleLine ? 'max-content' : ann.width * zoom,
                  minWidth: ann.width * zoom,
                  maxWidth: maxRightW,
                  minHeight: ann.height * zoom,
                  height: isSingleLine ? ann.height * zoom : undefined,
                  backgroundColor: ann.backgroundColor || 'transparent',
                  fontFamily: fontFamilyCss(ann.fontFamily, ann.text),
                  fontSize: ann.fontSize * zoom,
                  fontWeight: ann.bold ? 700 : 400,
                  fontStyle: ann.italic ? 'italic' : 'normal',
                  color: ann.color,
                  lineHeight: isMyanmar ? 1.55 : 1.24,
                  textAlign: ann.align,
                  paddingTop: isMyanmar ? Math.max(2, ann.fontSize * 0.08 * zoom) : 0,
                }}
                className={`absolute z-20 ${
                  isSelected
                    ? 'ring-2 ring-blue-500 rounded-[2px]'
                    : 'hover:ring-1 hover:ring-blue-300'
                } ${isEditing || isSelected || activeTool === 'edit-text' ? 'cursor-text' : 'cursor-move'}`}
              >
                {isEditing ? (
                  <textarea
                    value={ann.text}
                    autoFocus
                    wrap={isSingleLine ? 'off' : 'soft'}
                    onChange={(e) =>
                      onUpdateAnnotation(ann.id, { text: e.target.value }, false)
                    }
                    onBlur={() => onStartEditText(null)}
                    onKeyDown={(e) => {
                      if (e.key === 'Escape') {
                        onStartEditText(null);
                        onSelectAnnotation(null);
                      }
                      e.stopPropagation();
                    }}
                    className={`w-full h-full resize-none bg-transparent border-0 outline-none p-0 m-0 ${
                      isSingleLine ? 'overflow-visible whitespace-pre' : 'overflow-visible'
                    }`}
                    style={{
                      fontFamily: 'inherit',
                      fontSize: 'inherit',
                      fontWeight: 'inherit',
                      fontStyle: 'inherit',
                      color: 'inherit',
                      lineHeight: 'inherit',
                      textAlign: ann.align,
                      whiteSpace: isSingleLine ? 'pre' : 'pre-wrap',
                    }}
                  />
                ) : (
                  <div
                    className={`w-full h-full pointer-events-none ${
                      isSingleLine ? 'whitespace-pre' : 'whitespace-pre-wrap break-words'
                    }`}
                  >
                    {ann.text}
                  </div>
                )}

                {isSelected && (
                  <div
                    onPointerDown={(e) => startResize(e, ann)}
                    className="absolute -right-1.5 -bottom-1.5 w-3.5 h-3.5 bg-white border-2 border-blue-600 rounded-xs cursor-nwse-resize"
                  />
                )}
              </div>
            );
          }

          return null;
        })}

        {/* Live box preview during drag creation */}
        {drag.kind === 'create-box' && activeTool !== 'line' && activeTool !== 'arrow' && (
          <div
            style={{
              left: Math.min(drag.startX, drag.curX) * zoom,
              top: Math.min(drag.startY, drag.curY) * zoom,
              width: Math.abs(drag.curX - drag.startX) * zoom,
              height: Math.abs(drag.curY - drag.startY) * zoom,
              backgroundColor:
                activeTool === 'highlight'
                  ? defaults.highlightColor
                  : activeTool === 'whiteout'
                  ? defaults.whiteoutColor
                  : defaults.fillColor,
              opacity: activeTool === 'highlight' ? 0.35 : 0.9,
              border:
                activeTool === 'rect' || activeTool === 'circle'
                  ? `2px dashed ${defaults.strokeColor}`
                  : '1.5px dashed #3b82f6',
              borderRadius: activeTool === 'circle' ? '9999px' : '2px',
            }}
            className="absolute pointer-events-none z-30"
          />
        )}
      </div>

      <span className="mt-2 text-[11px] font-medium text-slate-400">Page {pageNumber}</span>
    </div>
  );
};
