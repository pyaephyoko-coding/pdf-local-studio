export type ToolMode =
  | 'select'
  | 'edit-text'
  | 'add-text'
  | 'highlight'
  | 'draw'
  | 'whiteout'
  | 'rect'
  | 'circle'
  | 'line'
  | 'arrow'
  | 'image'
  | 'signature';

export type FontFamilyKey = 'Helvetica' | 'Times' | 'Courier';

export interface BaseAnnotation {
  id: string;
  pageId: string;
  opacity?: number;
}

export interface TextAnnotation extends BaseAnnotation {
  type: 'text';
  x: number;
  y: number;
  width: number;
  height: number;
  text: string;
  fontSize: number;
  fontFamily: FontFamilyKey;
  color: string;
  bold: boolean;
  italic: boolean;
  align: 'left' | 'center' | 'right';
  backgroundColor?: string; // used for in-place edit-text cover
  isReplacement?: boolean;
}

export interface HighlightAnnotation extends BaseAnnotation {
  type: 'highlight';
  x: number;
  y: number;
  width: number;
  height: number;
  color: string;
}

export interface WhiteoutAnnotation extends BaseAnnotation {
  type: 'whiteout';
  x: number;
  y: number;
  width: number;
  height: number;
  color: string;
}

export interface ShapeAnnotation extends BaseAnnotation {
  type: 'rect' | 'circle' | 'line' | 'arrow';
  x: number;
  y: number;
  width: number;
  height: number;
  strokeColor: string;
  fillColor: string; // 'transparent' or hex
  strokeWidth: number;
  // for line & arrow endpoints relative to page
  x2?: number;
  y2?: number;
}

export interface DrawAnnotation extends BaseAnnotation {
  type: 'draw';
  points: Array<{ x: number; y: number }>;
  strokeColor: string;
  strokeWidth: number;
}

export interface ImageAnnotation extends BaseAnnotation {
  type: 'image' | 'signature';
  x: number;
  y: number;
  width: number;
  height: number;
  dataUrl: string; // PNG/JPEG data URL
  aspectRatio: number;
}

export type Annotation =
  | TextAnnotation
  | HighlightAnnotation
  | WhiteoutAnnotation
  | ShapeAnnotation
  | DrawAnnotation
  | ImageAnnotation;

export interface ExtractedTextSpan {
  id: string;
  text: string;
  x: number;
  y: number;
  width: number;
  height: number;
  fontSize: number;
  fontName: string;
  fontFamily: FontFamilyKey;
  bold: boolean;
  italic: boolean;
}

export interface PageItem {
  id: string;
  sourceDocIndex: number;
  sourcePageIndex: number; // -1 for blank page
  baseRotation: number;
  extraRotation: number; // 0, 90, 180, 270
  width: number;
  height: number;
  isBlank?: boolean;
}

export interface SourceDocument {
  id: string;
  name: string;
  bytes: Uint8Array;
}

export interface ToolDefaults {
  fontSize: number;
  fontFamily: FontFamilyKey;
  textColor: string;
  bold: boolean;
  italic: boolean;
  highlightColor: string;
  strokeColor: string;
  fillColor: string;
  strokeWidth: number;
  whiteoutColor: string;
  opacity: number;
}

export interface EditorHistoryState {
  pages: PageItem[];
  annotations: Annotation[];
}
