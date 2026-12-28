import React, { useEffect, useRef, useState } from 'react';
import { X, Eraser, Check } from 'lucide-react';

interface SignatureModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSave: (dataUrl: string, aspectRatio: number) => void;
}

const INK_COLORS = ['#0f172a', '#1d4ed8', '#dc2626'];
const TYPE_FONTS = [
  { label: 'Classic', css: 'italic 48px Georgia, "Times New Roman", serif' },
  { label: 'Script', css: 'italic 52px "Brush Script MT", "Segoe Script", cursive' },
  { label: 'Clean', css: '600 42px Inter, Arial, sans-serif' },
];

export const SignatureModal: React.FC<SignatureModalProps> = ({
  isOpen,
  onClose,
  onSave,
}) => {
  const [tab, setTab] = useState<'draw' | 'type'>('draw');
  const [inkColor, setInkColor] = useState(INK_COLORS[0]);
  const [typedName, setTypedName] = useState('');
  const [fontIdx, setFontIdx] = useState(1);
  const [hasStroke, setHasStroke] = useState(false);

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const drawingRef = useRef(false);
  const lastPointRef = useRef<{ x: number; y: number } | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setHasStroke(false);
    const canvas = canvasRef.current;
    if (canvas) {
      const ctx = canvas.getContext('2d');
      if (ctx) ctx.clearRect(0, 0, canvas.width, canvas.height);
    }
  }, [isOpen, tab]);

  if (!isOpen) return null;

  const getPos = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current!;
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((e.clientX - rect.left) / rect.width) * canvas.width,
      y: ((e.clientY - rect.top) / rect.height) * canvas.height,
    };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    drawingRef.current = true;
    lastPointRef.current = getPos(e);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!drawingRef.current || !canvasRef.current || !lastPointRef.current) return;
    const ctx = canvasRef.current.getContext('2d');
    if (!ctx) return;
    const pos = getPos(e);
    ctx.strokeStyle = inkColor;
    ctx.lineWidth = 3.2;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(lastPointRef.current.x, lastPointRef.current.y);
    ctx.lineTo(pos.x, pos.y);
    ctx.stroke();
    lastPointRef.current = pos;
    setHasStroke(true);
  };

  const handlePointerUp = () => {
    drawingRef.current = false;
    lastPointRef.current = null;
  };

  const clearCanvas = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    setHasStroke(false);
  };

  const handleApply = () => {
    if (tab === 'draw') {
      const canvas = canvasRef.current;
      if (!canvas || !hasStroke) return;
      onSave(canvas.toDataURL('image/png'), canvas.width / canvas.height);
      onClose();
      return;
    }

    if (!typedName.trim()) return;
    const offscreen = document.createElement('canvas');
    offscreen.width = 560;
    offscreen.height = 180;
    const ctx = offscreen.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, offscreen.width, offscreen.height);
    ctx.fillStyle = inkColor;
    ctx.font = TYPE_FONTS[fontIdx].css;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(typedName.trim(), offscreen.width / 2, offscreen.height / 2);
    onSave(offscreen.toDataURL('image/png'), offscreen.width / offscreen.height);
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 backdrop-blur-[2px] p-4">
      <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-lg overflow-hidden animate-fade-in">
        <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
          <h3 className="text-base font-bold text-slate-900">Create Signature</h3>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5">
          {/* Tabs */}
          <div className="flex gap-1 p-1 bg-slate-100 rounded-lg mb-4">
            <button
              onClick={() => setTab('draw')}
              className={`flex-1 py-1.5 text-sm font-medium rounded-md transition cursor-pointer ${
                tab === 'draw' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Draw
            </button>
            <button
              onClick={() => setTab('type')}
              className={`flex-1 py-1.5 text-sm font-medium rounded-md transition cursor-pointer ${
                tab === 'type' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Type
            </button>
          </div>

          {/* Color picker */}
          <div className="flex items-center justify-between mb-3">
            <div className="flex items-center gap-2">
              <span className="text-xs font-medium text-slate-500">Ink:</span>
              {INK_COLORS.map((color) => (
                <button
                  key={color}
                  onClick={() => setInkColor(color)}
                  className={`w-6 h-6 rounded-full border-2 transition cursor-pointer ${
                    inkColor === color ? 'border-blue-500 scale-110' : 'border-transparent'
                  }`}
                  style={{ backgroundColor: color }}
                />
              ))}
            </div>
            {tab === 'draw' && (
              <button
                onClick={clearCanvas}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 hover:text-slate-800 cursor-pointer"
              >
                <Eraser className="w-3.5 h-3.5" />
                Clear
              </button>
            )}
          </div>

          {tab === 'draw' ? (
            <div className="relative border-2 border-dashed border-slate-300 rounded-xl bg-slate-50/60 overflow-hidden">
              <canvas
                ref={canvasRef}
                width={520}
                height={180}
                onPointerDown={handlePointerDown}
                onPointerMove={handlePointerMove}
                onPointerUp={handlePointerUp}
                onPointerLeave={handlePointerUp}
                className="w-full h-44 touch-none cursor-crosshair block"
              />
              {!hasStroke && (
                <div className="pointer-events-none absolute inset-0 flex items-center justify-center text-sm text-slate-400">
                  Draw your signature here
                </div>
              )}
              <div className="pointer-events-none absolute bottom-6 left-8 right-8 border-b border-slate-300/80" />
            </div>
          ) : (
            <div className="space-y-3">
              <input
                type="text"
                value={typedName}
                onChange={(e) => setTypedName(e.target.value)}
                placeholder="Type your full name..."
                className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-500"
                autoFocus
              />
              <div className="grid grid-cols-3 gap-2">
                {TYPE_FONTS.map((f, idx) => (
                  <button
                    key={f.label}
                    onClick={() => setFontIdx(idx)}
                    className={`py-2 px-3 rounded-lg border text-xs font-medium cursor-pointer transition ${
                      fontIdx === idx
                        ? 'border-blue-500 bg-blue-50 text-blue-700'
                        : 'border-slate-200 text-slate-600 hover:bg-slate-50'
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
              <div className="h-28 rounded-xl border border-slate-200 bg-slate-50 flex items-center justify-center overflow-hidden px-4">
                <span
                  style={{
                    color: inkColor,
                    fontFamily:
                      fontIdx === 0
                        ? 'Georgia, serif'
                        : fontIdx === 1
                        ? '"Brush Script MT", "Segoe Script", cursive'
                        : 'Inter, Arial, sans-serif',
                    fontStyle: fontIdx === 2 ? 'normal' : 'italic',
                    fontWeight: fontIdx === 2 ? 600 : 400,
                    fontSize: '36px',
                  }}
                >
                  {typedName || 'Signature Preview'}
                </span>
              </div>
            </div>
          )}
        </div>

        <div className="px-5 py-3.5 bg-slate-50 border-t border-slate-100 flex justify-end gap-2">
          <button
            onClick={onClose}
            className="px-4 py-2 rounded-lg text-sm font-medium text-slate-600 hover:bg-slate-200/70 cursor-pointer"
          >
            Cancel
          </button>
          <button
            onClick={handleApply}
            disabled={tab === 'draw' ? !hasStroke : !typedName.trim()}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-sm font-semibold bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
          >
            <Check className="w-4 h-4" />
            Place Signature
          </button>
        </div>
      </div>
    </div>
  );
};
