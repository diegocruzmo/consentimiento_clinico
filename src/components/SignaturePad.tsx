'use client';
import { useEffect, useRef, useState } from 'react';

export type SignatureMethod = 'drawn' | 'typed';

/**
 * Dos formas de firmar. La escrita existe para quien no puede trazar con el
 * dedo o el ratón y para quien navega solo con teclado: sin ella el formulario
 * sería imposible de completar para parte de los titulares.
 */
export function SignaturePad({ onChange }: { onChange: (value: string, method: SignatureMethod) => void }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const drawing = useRef(false);
  const [hasInk, setHasInk] = useState(false);
  const [mode, setMode] = useState<SignatureMethod>('drawn');
  const [typed, setTyped] = useState('');

  useEffect(() => {
    const c = canvas.current;
    if (!c || mode !== 'drawn') return;
    const ctx = c.getContext('2d');
    if (!ctx) return;
    const resize = () => {
      if (hasInk) return;
      const ratio = window.devicePixelRatio || 1;
      c.width = Math.round(c.clientWidth * ratio);
      c.height = Math.round(170 * ratio);
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
      ctx.lineWidth = 2.5;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.strokeStyle = '#173e48';
    };
    resize();
    window.addEventListener('resize', resize);
    return () => window.removeEventListener('resize', resize);
  }, [hasInk, mode]);

  function clear() {
    const c = canvas.current;
    if (c) c.getContext('2d')?.clearRect(0, 0, c.width, c.height);
    setHasInk(false);
    onChange('', 'drawn');
  }

  function renderTyped(value: string) {
    setTyped(value);
    const text = value.trim();
    if (!text) return onChange('', 'typed');
    const c = document.createElement('canvas');
    c.width = 700;
    c.height = 200;
    const ctx = c.getContext('2d');
    if (!ctx) return;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, c.width, c.height);
    ctx.fillStyle = '#173e48';
    ctx.textBaseline = 'middle';
    let size = 64;
    do {
      ctx.font = `italic ${size}px "Brush Script MT", "Segoe Script", cursive, serif`;
      size -= 2;
    } while (ctx.measureText(text).width > c.width - 60 && size > 18);
    ctx.fillText(text, 30, c.height / 2);
    onChange(c.toDataURL('image/png'), 'typed');
  }

  const point = (event: React.PointerEvent<HTMLCanvasElement>) => {
    const box = event.currentTarget.getBoundingClientRect();
    return { x: event.clientX - box.left, y: event.clientY - box.top };
  };

  return (
    <div className="signature-area">
      <div className="signature-modes" role="group" aria-label="Forma de firmar">
        <button type="button" className={mode === 'drawn' ? 'selected' : ''} onClick={() => { setMode('drawn'); setTyped(''); onChange('', 'drawn'); }}>
          Dibujar la firma
        </button>
        <button type="button" className={mode === 'typed' ? 'selected' : ''} onClick={() => { setMode('typed'); clear(); }}>
          Escribir mi nombre
        </button>
      </div>

      {mode === 'drawn' ? (
        <>
          <div className="signature-canvas">
            <canvas
              ref={canvas}
              aria-label="Dibuja tu firma aquí"
              onPointerDown={(e) => {
                e.currentTarget.setPointerCapture(e.pointerId);
                drawing.current = true;
                const p = point(e);
                const ctx = e.currentTarget.getContext('2d');
                ctx?.beginPath();
                ctx?.moveTo(p.x, p.y);
                ctx?.lineTo(p.x + 0.1, p.y + 0.1);
                ctx?.stroke();
                setHasInk(true);
              }}
              onPointerMove={(e) => {
                if (!drawing.current) return;
                const p = point(e);
                const ctx = e.currentTarget.getContext('2d');
                ctx?.lineTo(p.x, p.y);
                ctx?.stroke();
              }}
              onPointerUp={(e) => {
                if (!drawing.current) return;
                drawing.current = false;
                onChange(e.currentTarget.toDataURL('image/png'), 'drawn');
              }}
              onPointerCancel={(e) => {
                drawing.current = false;
                onChange(e.currentTarget.toDataURL('image/png'), 'drawn');
              }}
            />
          </div>
          <div className="signature-foot">
            <span>Firma con el dedo, el ratón o un lápiz digital</span>
            <button type="button" className="text-link" onClick={clear}>Borrar firma</button>
          </div>
        </>
      ) : (
        <>
          <label className="typed-signature">
            Escribe tu nombre completo como firma
            <input value={typed} onChange={(e) => renderTyped(e.target.value)} maxLength={80} autoComplete="name" placeholder="Nombre y apellidos" />
          </label>
          {typed.trim() && <p className="typed-preview" aria-hidden>{typed}</p>}
          <p className="small muted">Escribir tu nombre aquí equivale a firmar este documento.</p>
        </>
      )}
    </div>
  );
}
