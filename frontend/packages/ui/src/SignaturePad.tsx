import { forwardRef, useImperativeHandle, useRef, useState } from 'react';
import { Button } from './Button';

export interface SignaturePadHandle {
  /** Ảnh PNG của chữ ký; null khi chưa ký hoặc trình duyệt không xuất được ảnh. */
  toBlob: () => Promise<Blob | null>;
  clear: () => void;
}

export interface SignaturePadProps {
  label?: string;
  /** Gọi khi có hoặc không còn nét vẽ. */
  onInkChange: (hasInk: boolean) => void;
}

/** Khung chữ ký vẽ tay trên màn hình, dùng cho khách chốt biên bản (CLAUDE.md Mục 7.3 TN-03). */
export const SignaturePad = forwardRef<SignaturePadHandle, SignaturePadProps>(function SignaturePad({ label = 'Chữ ký của khách', onInkChange }, ref) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const drawing = useRef(false);
  const [hasInk, setHasInk] = useState(false);

  const setInk = (value: boolean) => {
    setHasInk(value);
    onInkChange(value);
  };
  const point = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    // Toạ độ theo kích thước thật của canvas, kể cả khi CSS co giãn khung.
    const sx = rect.width ? e.currentTarget.width / rect.width : 1;
    const sy = rect.height ? e.currentTarget.height / rect.height : 1;
    return { x: (e.clientX - rect.left) * sx, y: (e.clientY - rect.top) * sy };
  };
  const ctx = () => canvas.current?.getContext?.('2d') ?? null;

  function clear() {
    const c = canvas.current;
    const g = ctx();
    if (c && g) g.clearRect(0, 0, c.width, c.height);
    setInk(false);
  }

  useImperativeHandle(ref, () => ({
    clear,
    toBlob: () => new Promise((resolve) => {
      const c = canvas.current;
      if (!c || typeof c.toBlob !== 'function') return resolve(null);
      c.toBlob((b) => resolve(b), 'image/png');
    }),
  }));

  return (
    <div className="signature-pad">
      <span className="field__label" id="sig-label">{label}</span>
      <canvas
        ref={canvas}
        className="signature-pad__canvas"
        width={640}
        height={160}
        role="img"
        aria-labelledby="sig-label"
        onPointerDown={(e) => {
          drawing.current = true;
          e.currentTarget.setPointerCapture?.(e.pointerId);
          const g = ctx();
          const p = point(e);
          g?.beginPath();
          g?.moveTo(p.x, p.y);
        }}
        onPointerMove={(e) => {
          if (!drawing.current) return;
          const g = ctx();
          const p = point(e);
          if (g) {
            g.lineWidth = 2.5;
            g.lineCap = 'round';
            g.strokeStyle = '#1B2420';
            g.lineTo(p.x, p.y);
            g.stroke();
          }
          if (!hasInk) setInk(true);
        }}
        onPointerUp={() => {
          drawing.current = false;
        }}
        onPointerLeave={() => {
          drawing.current = false;
        }}
      />
      <div><Button kind="ghost" onClick={clear} disabled={!hasInk}>Ký lại</Button></div>
    </div>
  );
});
