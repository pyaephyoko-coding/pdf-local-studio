import * as pdfjsLib from 'pdfjs-dist';
import pdfjsWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import { PDFDocument, StandardFonts, degrees, rgb, PDFPage, PDFFont } from 'pdf-lib';
import type {
  Annotation,
  ExtractedTextSpan,
  FontFamilyKey,
  PageItem,
  SourceDocument,
} from '../types/editor';
import { hexToRgb, uid } from './id';

// Bundle the PDF.js worker locally so the app works 100% offline with no CDN.
pdfjsLib.GlobalWorkerOptions.workerSrc = pdfjsWorkerUrl;

export interface LoadedPdfHandle {
  docIndex: number;
  pdfjsDoc: pdfjsLib.PDFDocumentProxy;
}

export async function openPdfJsDocument(bytes: Uint8Array): Promise<pdfjsLib.PDFDocumentProxy> {
  // Pass a copy because PDF.js may transfer/detach the underlying ArrayBuffer
  const copy = bytes.slice();
  const loadingTask = pdfjsLib.getDocument({ data: copy });
  return await loadingTask.promise;
}

export async function buildPageItemsFromDoc(
  pdfjsDoc: pdfjsLib.PDFDocumentProxy,
  sourceDocIndex: number
): Promise<PageItem[]> {
  const items: PageItem[] = [];
  for (let i = 1; i <= pdfjsDoc.numPages; i++) {
    const page = await pdfjsDoc.getPage(i);
    const viewport = page.getViewport({ scale: 1 });
    items.push({
      id: uid('pg'),
      sourceDocIndex,
      sourcePageIndex: i - 1,
      baseRotation: page.rotate || 0,
      extraRotation: 0,
      width: viewport.width,
      height: viewport.height,
    });
  }
  return items;
}

const MYANMAR_CHAR_RE = /[\u1000-\u109F\uAA60-\uAA7F\uA9E0-\uA9FF]/;
const MYANMAR_COMBINING_START_RE =
  /^[\p{M}\u102B-\u103E\u1056-\u1059\u105E-\u1060\u1062-\u1064\u1067-\u106D\u1071-\u1074\u1082-\u108D\u108F\u109A-\u109D\uA9E5\uAA7C]/u;
const MYANMAR_NO_SPACE_AFTER_RE = /[\u1031\u1039\u103B-\u103E]$/;
const BROKEN_SPACE_BEFORE_COMBINING_RE =
  /[\t ]+([\u102B-\u103E\u1056-\u1059\u105E-\u1060\u1062-\u1064\u1067-\u106D\u1071-\u1074\u1082-\u108D\u108F\u109A-\u109D\uA9E5\uAA7C])/g;

function normalizeExtractedText(text: string): string {
  // Remove accidental spaces inserted before Myanmar combining marks / dependent vowels
  return text.replace(BROKEN_SPACE_BEFORE_COMBINING_RE, '$1');
}

function hasNonWinAnsiChars(text: string): boolean {
  return /[^\x20-\x7E\xA0-\xFF\n\r\t]/.test(text);
}

function renderUnicodeTextToPng(
  text: string,
  fontFamily: FontFamilyKey,
  fontSize: number,
  width: number,
  color: string,
  bold: boolean,
  italic: boolean,
  align: 'left' | 'center' | 'right'
): { dataUrl: string; width: number; height: number } {
  const isMyanmar = MYANMAR_CHAR_RE.test(text);
  const scale = 3; // high-DPI crisp rasterization for PDF print quality
  const padX = 2;
  const padY = Math.ceil(fontSize * 0.35);
  const lineHeight = fontSize * (isMyanmar ? 1.55 : 1.28);

  const familyCss =
    fontFamily === 'Times'
      ? '"Myanmar Text", "Pyidaungsu", "Padauk", "Noto Sans Myanmar", "Times New Roman", Times, Georgia, serif'
      : fontFamily === 'Courier'
      ? '"Myanmar Text", "Pyidaungsu", "Padauk", "Noto Sans Myanmar", "Courier New", Courier, monospace'
      : '"Myanmar Text", "Pyidaungsu", "Padauk", "Noto Sans Myanmar", Helvetica, Arial, Inter, sans-serif';

  const fontSpec = `${italic ? 'italic ' : ''}${bold ? '700 ' : '400 '}${fontSize}px ${familyCss}`;

  const measureCanvas = document.createElement('canvas');
  const mctx = measureCanvas.getContext('2d')!;
  mctx.font = fontSpec;

  const maxW = Math.max(20, width);
  const paragraphs = text.split('\n');
  const lines: string[] = [];

  for (const para of paragraphs) {
    if (!para) {
      lines.push('');
      continue;
    }
    const words = para.split(/(\s+)/);
    let current = '';
    for (const token of words) {
      const candidate = current + token;
      if (current && mctx.measureText(candidate).width > maxW && !/^\s+$/.test(token)) {
        lines.push(current.trimEnd());
        current = token.trimStart();
      } else {
        current = candidate;
      }
    }
    if (current) lines.push(current.trimEnd());
  }

  const totalH = Math.max(lineHeight + padY * 2, lines.length * lineHeight + padY * 2);
  const canvas = document.createElement('canvas');
  canvas.width = Math.ceil((maxW + padX * 2) * scale);
  canvas.height = Math.ceil(totalH * scale);
  const ctx = canvas.getContext('2d')!;
  ctx.scale(scale, scale);
  ctx.clearRect(0, 0, maxW + padX * 2, totalH);
  ctx.font = fontSpec;
  ctx.fillStyle = color;
  ctx.textBaseline = 'top';
  ctx.textAlign = align;

  const drawX = align === 'center' ? padX + maxW / 2 : align === 'right' ? padX + maxW : padX;
  for (let i = 0; i < lines.length; i++) {
    ctx.fillText(lines[i], drawX, padY + i * lineHeight);
  }

  return {
    dataUrl: canvas.toDataURL('image/png'),
    width: maxW + padX * 2,
    height: totalH,
  };
}

function classifyFont(fontName: string): { fontFamily: FontFamilyKey; bold: boolean; italic: boolean } {
  const lower = fontName.toLowerCase();
  const bold = lower.includes('bold') || lower.includes('black') || lower.includes('heavy') || lower.includes('semibold');
  const italic = lower.includes('italic') || lower.includes('oblique');
  let fontFamily: FontFamilyKey = 'Helvetica';
  if (lower.includes('times') || lower.includes('serif') || lower.includes('georgia') || lower.includes('garamond')) {
    fontFamily = 'Times';
  } else if (lower.includes('courier') || lower.includes('mono') || lower.includes('consolas')) {
    fontFamily = 'Courier';
  }
  return { fontFamily, bold, italic };
}

export async function extractTextSpansFromPage(
  pdfjsDoc: pdfjsLib.PDFDocumentProxy,
  sourcePageIndex: number,
  extraRotation: number
): Promise<ExtractedTextSpan[]> {
  const page = await pdfjsDoc.getPage(sourcePageIndex + 1);
  const totalRotation = (page.rotate + extraRotation) % 360;
  const viewport = page.getViewport({ scale: 1, rotation: totalRotation });
  const textContent = await page.getTextContent();
  const styles = textContent.styles || {};

  const rawSpans: ExtractedTextSpan[] = [];
  for (const item of textContent.items) {
    if (!('str' in item)) continue;
    const str = item.str;
    if (!str || !str.trim()) continue;

    const tx = pdfjsLib.Util.transform(viewport.transform, item.transform);
    const fontHeight = Math.hypot(tx[2], tx[3]) || Math.abs(item.height) || 12;
    const width = Math.max(item.width * (viewport.scale || 1), fontHeight * 0.5);
    const x = tx[4];
    const y = tx[5] - fontHeight * 0.85;
    const style = styles[item.fontName];
    const fontName = style?.fontFamily || item.fontName || '';
    const { fontFamily, bold, italic } = classifyFont(fontName);

    rawSpans.push({
      id: uid('txtspan'),
      text: str,
      x,
      y,
      width,
      height: fontHeight * 1.15,
      fontSize: Math.max(6, Math.round(fontHeight * 10) / 10),
      fontName,
      fontFamily,
      bold,
      italic,
    });
  }

  // Group spans into horizontal baseline buckets FIRST, then sort left-to-right by x.
  // This prevents Myanmar/complex-script lines from splitting when a combining mark
  // or slightly shifted run has a slightly different y coordinate.
  const lineBuckets: Array<{ baselineY: number; fontSize: number; spans: ExtractedTextSpan[] }> = [];
  for (const span of rawSpans) {
    const bucket = lineBuckets.find(
      (b) =>
        Math.abs(b.baselineY - span.y) < Math.max(6, Math.max(b.fontSize, span.fontSize) * 0.55) &&
        Math.abs(b.fontSize - span.fontSize) < Math.max(3, Math.min(b.fontSize, span.fontSize) * 0.35)
    );
    if (bucket) {
      bucket.spans.push(span);
      bucket.baselineY = (bucket.baselineY + span.y) / 2;
    } else {
      lineBuckets.push({ baselineY: span.y, fontSize: span.fontSize, spans: [span] });
    }
  }

  lineBuckets.sort((a, b) => a.baselineY - b.baselineY);
  const merged: ExtractedTextSpan[] = [];

  for (const bucket of lineBuckets) {
    bucket.spans.sort((a, b) => a.x - b.x);
    for (const span of bucket.spans) {
      const prev = merged[merged.length - 1];
      const sameBucket =
        prev &&
        Math.abs(prev.y - span.y) < Math.max(6, Math.max(prev.fontSize, span.fontSize) * 0.55);
      const bothMyanmar =
        prev && (MYANMAR_CHAR_RE.test(prev.text) || MYANMAR_CHAR_RE.test(span.text));
      const maxGapFactor = bothMyanmar ? 3.2 : 1.8;

      if (
        prev &&
        sameBucket &&
        span.x - (prev.x + prev.width) < prev.fontSize * maxGapFactor &&
        span.x >= prev.x - prev.fontSize * 0.8
      ) {
        const gap = span.x - (prev.x + prev.width);
        const isCombiningStart = MYANMAR_COMBINING_START_RE.test(span.text);
        const isNoSpaceAfter = MYANMAR_NO_SPACE_AFTER_RE.test(prev.text);
        // Myanmar has no spaces between most words; only insert a space for a clear visual word gap
        const spaceThreshold = bothMyanmar ? prev.fontSize * 0.55 : prev.fontSize * 0.16;
        const needsSpace =
          !isCombiningStart &&
          !isNoSpaceAfter &&
          gap > spaceThreshold &&
          !prev.text.endsWith(' ') &&
          !span.text.startsWith(' ');
        prev.text = normalizeExtractedText(`${prev.text}${needsSpace ? ' ' : ''}${span.text}`);
        const newRight = Math.max(prev.x + prev.width, span.x + span.width);
        prev.x = Math.min(prev.x, span.x);
        prev.y = Math.min(prev.y, span.y);
        prev.width = newRight - prev.x;
        prev.height = Math.max(prev.height, span.height);
      } else {
        merged.push({ ...span, text: normalizeExtractedText(span.text) });
      }
    }
  }

  return merged;
}

function getStandardFontKey(family: FontFamilyKey, bold: boolean, italic: boolean): StandardFonts {
  if (family === 'Times') {
    if (bold && italic) return StandardFonts.TimesRomanBoldItalic;
    if (bold) return StandardFonts.TimesRomanBold;
    if (italic) return StandardFonts.TimesRomanItalic;
    return StandardFonts.TimesRoman;
  }
  if (family === 'Courier') {
    if (bold && italic) return StandardFonts.CourierBoldOblique;
    if (bold) return StandardFonts.CourierBold;
    if (italic) return StandardFonts.CourierOblique;
    return StandardFonts.Courier;
  }
  if (bold && italic) return StandardFonts.HelveticaBoldOblique;
  if (bold) return StandardFonts.HelveticaBold;
  if (italic) return StandardFonts.HelveticaOblique;
  return StandardFonts.Helvetica;
}

function wrapTextLines(text: string, font: PDFFont, fontSize: number, maxWidth: number): string[] {
  const paragraphs = text.split('\n');
  const lines: string[] = [];
  for (const para of paragraphs) {
    if (!para) {
      lines.push('');
      continue;
    }
    const words = para.split(/\s+/);
    let current = '';
    for (const word of words) {
      const candidate = current ? `${current} ${word}` : word;
      let width = 0;
      try {
        width = font.widthOfTextAtSize(candidate, fontSize);
      } catch {
        width = candidate.length * fontSize * 0.55;
      }
      if (maxWidth > 0 && width > maxWidth && current) {
        lines.push(current);
        current = word;
      } else {
        current = candidate;
      }
    }
    if (current) lines.push(current);
  }
  return lines;
}

// Convert non-WinAnsi chars safely for standard PDF fonts
function sanitizeWinAnsi(text: string): string {
  return text.replace(/[^\x20-\x7E\xA0-\xFF\n]/g, '?');
}

export async function exportPdfDocument(
  sourceDocs: SourceDocument[],
  pages: PageItem[],
  annotations: Annotation[]
): Promise<Uint8Array> {
  const outDoc = await PDFDocument.create();
  const loadedPdfLibDocs = new Map<number, PDFDocument>();
  const fontCache = new Map<StandardFonts, PDFFont>();

  const getFont = async (key: StandardFonts): Promise<PDFFont> => {
    const existing = fontCache.get(key);
    if (existing) return existing;
    const embedded = await outDoc.embedFont(key);
    fontCache.set(key, embedded);
    return embedded;
  };

  for (const pageItem of pages) {
    let outPage: PDFPage;

    if (pageItem.isBlank || pageItem.sourcePageIndex < 0) {
      outPage = outDoc.addPage([pageItem.width, pageItem.height]);
    } else {
      let srcDoc = loadedPdfLibDocs.get(pageItem.sourceDocIndex);
      if (!srcDoc) {
        const src = sourceDocs[pageItem.sourceDocIndex];
        srcDoc = await PDFDocument.load(src.bytes.slice(), { ignoreEncryption: true });
        loadedPdfLibDocs.set(pageItem.sourceDocIndex, srcDoc);
      }
      const [copied] = await outDoc.copyPages(srcDoc, [pageItem.sourcePageIndex]);
      const finalRotation = (pageItem.baseRotation + pageItem.extraRotation) % 360;
      if (finalRotation !== 0 || pageItem.extraRotation !== 0) {
        copied.setRotation(degrees(finalRotation));
      }
      outPage = outDoc.addPage(copied);
    }

    const pageAnns = annotations.filter((a) => a.pageId === pageItem.id);
    if (pageAnns.length === 0) continue;

    // UI coordinate space is top-left origin with dimensions (pageItem.width, pageItem.height).
    // Map directly to the PDF page's visible top-left space.
    const { width: pdfW, height: pdfH } = outPage.getSize();
    const rot = ((outPage.getRotation().angle % 360) + 360) % 360;
    const visW = rot === 90 || rot === 270 ? pdfH : pdfW;
    const visH = rot === 90 || rot === 270 ? pdfW : pdfH;
    const sx = visW / pageItem.width;
    const sy = visH / pageItem.height;

    const toPdfPoint = (ux: number, uy: number) => {
      const vx = ux * sx;
      const vy = uy * sy;
      if (rot === 90) return { x: vy, y: vx };
      if (rot === 180) return { x: pdfW - vx, y: vy };
      if (rot === 270) return { x: pdfW - vy, y: pdfH - vx };
      return { x: vx, y: pdfH - vy };
    };

    for (const ann of pageAnns) {
      const opacity = ann.opacity ?? 1;

      if (ann.type === 'whiteout') {
        const c = hexToRgb(ann.color || '#ffffff');
        const p1 = toPdfPoint(ann.x, ann.y + ann.height);
        const p2 = toPdfPoint(ann.x + ann.width, ann.y);
        outPage.drawRectangle({
          x: Math.min(p1.x, p2.x),
          y: Math.min(p1.y, p2.y),
          width: Math.abs(p2.x - p1.x),
          height: Math.abs(p2.y - p1.y),
          color: rgb(c.r, c.g, c.b),
          opacity,
        });
      } else if (ann.type === 'highlight') {
        const c = hexToRgb(ann.color || '#fde047');
        const p1 = toPdfPoint(ann.x, ann.y + ann.height);
        const p2 = toPdfPoint(ann.x + ann.width, ann.y);
        outPage.drawRectangle({
          x: Math.min(p1.x, p2.x),
          y: Math.min(p1.y, p2.y),
          width: Math.abs(p2.x - p1.x),
          height: Math.abs(p2.y - p1.y),
          color: rgb(c.r, c.g, c.b),
          opacity: ann.opacity ?? 0.38,
        });
      } else if (ann.type === 'rect') {
        const sc = hexToRgb(ann.strokeColor || '#2563eb');
        const hasFill = ann.fillColor && ann.fillColor !== 'transparent';
        const fc = hasFill ? hexToRgb(ann.fillColor) : undefined;
        const p1 = toPdfPoint(ann.x, ann.y + ann.height);
        const p2 = toPdfPoint(ann.x + ann.width, ann.y);
        outPage.drawRectangle({
          x: Math.min(p1.x, p2.x),
          y: Math.min(p1.y, p2.y),
          width: Math.abs(p2.x - p1.x),
          height: Math.abs(p2.y - p1.y),
          borderColor: rgb(sc.r, sc.g, sc.b),
          borderWidth: ann.strokeWidth * sx,
          color: fc ? rgb(fc.r, fc.g, fc.b) : undefined,
          opacity,
        });
      } else if (ann.type === 'circle') {
        const sc = hexToRgb(ann.strokeColor || '#2563eb');
        const hasFill = ann.fillColor && ann.fillColor !== 'transparent';
        const fc = hasFill ? hexToRgb(ann.fillColor) : undefined;
        const center = toPdfPoint(ann.x + ann.width / 2, ann.y + ann.height / 2);
        const xScale = (ann.width / 2) * sx;
        const yScale = (ann.height / 2) * sy;
        outPage.drawEllipse({
          x: center.x,
          y: center.y,
          xScale: rot === 90 || rot === 270 ? yScale : xScale,
          yScale: rot === 90 || rot === 270 ? xScale : yScale,
          borderColor: rgb(sc.r, sc.g, sc.b),
          borderWidth: ann.strokeWidth * sx,
          color: fc ? rgb(fc.r, fc.g, fc.b) : undefined,
          opacity,
        });
      } else if (ann.type === 'line' || ann.type === 'arrow') {
        const sc = hexToRgb(ann.strokeColor || '#2563eb');
        const start = toPdfPoint(ann.x, ann.y);
        const end = toPdfPoint(ann.x2 ?? ann.x + ann.width, ann.y2 ?? ann.y + ann.height);
        outPage.drawLine({
          start,
          end,
          thickness: ann.strokeWidth * sx,
          color: rgb(sc.r, sc.g, sc.b),
          opacity,
        });
        if (ann.type === 'arrow') {
          const dx = end.x - start.x;
          const dy = end.y - start.y;
          const angle = Math.atan2(dy, dx);
          const headLen = Math.max(8, ann.strokeWidth * 4) * sx;
          const pA = {
            x: end.x - headLen * Math.cos(angle - Math.PI / 6),
            y: end.y - headLen * Math.sin(angle - Math.PI / 6),
          };
          const pB = {
            x: end.x - headLen * Math.cos(angle + Math.PI / 6),
            y: end.y - headLen * Math.sin(angle + Math.PI / 6),
          };
          outPage.drawLine({ start: end, end: pA, thickness: ann.strokeWidth * sx, color: rgb(sc.r, sc.g, sc.b), opacity });
          outPage.drawLine({ start: end, end: pB, thickness: ann.strokeWidth * sx, color: rgb(sc.r, sc.g, sc.b), opacity });
        }
      } else if (ann.type === 'draw') {
        if (ann.points.length < 2) continue;
        const sc = hexToRgb(ann.strokeColor || '#ef4444');
        for (let i = 1; i < ann.points.length; i++) {
          const start = toPdfPoint(ann.points[i - 1].x, ann.points[i - 1].y);
          const end = toPdfPoint(ann.points[i].x, ann.points[i].y);
          outPage.drawLine({
            start,
            end,
            thickness: ann.strokeWidth * sx,
            color: rgb(sc.r, sc.g, sc.b),
            opacity,
          });
        }
      } else if (ann.type === 'text') {
        if (ann.backgroundColor && ann.backgroundColor !== 'transparent') {
          const bg = hexToRgb(ann.backgroundColor);
          const p1 = toPdfPoint(ann.x - 1.5, ann.y + ann.height + 1.5);
          const p2 = toPdfPoint(ann.x + ann.width + 1.5, ann.y - 1.5);
          outPage.drawRectangle({
            x: Math.min(p1.x, p2.x),
            y: Math.min(p1.y, p2.y),
            width: Math.abs(p2.x - p1.x),
            height: Math.abs(p2.y - p1.y),
            color: rgb(bg.r, bg.g, bg.b),
          });
        }

        if (hasNonWinAnsiChars(ann.text)) {
          // Complex scripts like Myanmar Unicode require OpenType shaping; render via browser canvas
          // and embed as a crisp high-DPI transparent PNG so export works 100% offline.
          const rendered = renderUnicodeTextToPng(
            normalizeExtractedText(ann.text),
            ann.fontFamily,
            ann.fontSize,
            ann.width,
            ann.color || '#0f172a',
            ann.bold,
            ann.italic,
            ann.align
          );
          const res = await fetch(rendered.dataUrl);
          const imgBytes = new Uint8Array(await res.arrayBuffer());
          const img = await outDoc.embedPng(imgBytes);
          const padOffsetY = Math.ceil(ann.fontSize * 0.35);
          const pos = toPdfPoint(ann.x - 2, ann.y - padOffsetY + rendered.height);
          outPage.drawImage(img, {
            x: pos.x,
            y: pos.y,
            width: rendered.width * sx,
            height: rendered.height * sy,
            opacity,
            rotate: rot === 0 ? undefined : degrees(rot),
          });
        } else {
          const fontKey = getStandardFontKey(ann.fontFamily, ann.bold, ann.italic);
          const font = await getFont(fontKey);
          const c = hexToRgb(ann.color || '#0f172a');
          const fontSize = ann.fontSize * sy;
          const isSingleLineReplacement = Boolean(ann.isReplacement && !ann.text.includes('\n'));
          const effectiveMaxWidth = isSingleLineReplacement
            ? Math.max(ann.width * sx, (visW - ann.x * sx - 8))
            : Math.max(20, ann.width * sx);
          const lines = wrapTextLines(sanitizeWinAnsi(ann.text), font, fontSize, effectiveMaxWidth);
          const lineHeight = fontSize * 1.24;

          for (let i = 0; i < lines.length; i++) {
            const line = lines[i];
            const textWidth = font.widthOfTextAtSize(line, fontSize);
            let offsetX = 0;
            if (ann.align === 'center') offsetX = Math.max(0, (ann.width * sx - textWidth) / 2);
            if (ann.align === 'right') offsetX = Math.max(0, ann.width * sx - textWidth);
            const pos = toPdfPoint(ann.x + offsetX / sx, ann.y + fontSize * 0.92 + i * (lineHeight / sy));
            outPage.drawText(line, {
              x: pos.x,
              y: pos.y,
              size: fontSize,
              font,
              color: rgb(c.r, c.g, c.b),
              opacity,
              rotate: rot === 0 ? undefined : degrees(rot),
            });
          }
        }
      } else if (ann.type === 'image' || ann.type === 'signature') {
        try {
          const isPng = ann.dataUrl.startsWith('data:image/png');
          const res = await fetch(ann.dataUrl);
          const imgBytes = new Uint8Array(await res.arrayBuffer());
          const img = isPng ? await outDoc.embedPng(imgBytes) : await outDoc.embedJpg(imgBytes);
          const pos = toPdfPoint(ann.x, ann.y + ann.height);
          outPage.drawImage(img, {
            x: pos.x,
            y: pos.y,
            width: ann.width * sx,
            height: ann.height * sy,
            opacity,
            rotate: rot === 0 ? undefined : degrees(rot),
          });
        } catch (err) {
          console.error('Failed to embed image/signature during export:', err);
        }
      }
    }
  }

  return await outDoc.save();
}
