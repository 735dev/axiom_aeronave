import { useLayoutEffect, useRef, useState, type PointerEvent } from 'react';
import { Button } from '@/shared/components/ui/button';
import { useT } from '@/shared/hooks/useT';
import { hasInk } from '@/shared/utils/signatureRules';

interface Props {
  busy: boolean;
  onCancel: () => void;
  onUse: (dataUrl: string) => void;
}

/**
 * Draws the person's own signature on a white sheet and exports a PNG.
 * The sheet is the image that gets stored: a CSS background would not
 * travel with the file.
 */
export function SignaturePad({ busy, onCancel, onUse }: Props) {
  const t = useT();
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const drawing = useRef(false);
  const [ink, setInk] = useState(false);
  const [blank, setBlank] = useState(false);

  const paintPaper = () => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.restore();
  };

  useLayoutEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const fit = () => {
      const width = canvas.clientWidth;
      const height = canvas.clientHeight;
      if (width < 2 || height < 2) return;
      const ratio = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.round(width * ratio);
      canvas.height = Math.round(height * ratio);
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
      ctx.lineWidth = 2.4;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.strokeStyle = '#111111';
      paintPaper();
      setInk(false);
    };
    fit();
  }, []);

  const point = (event: PointerEvent<HTMLCanvasElement>) => {
    const rect = event.currentTarget.getBoundingClientRect();
    return { x: event.clientX - rect.left, y: event.clientY - rect.top };
  };

  const stroke = (event: PointerEvent<HTMLCanvasElement>) => {
    const ctx = event.currentTarget.getContext('2d');
    if (!ctx || !drawing.current) return;
    const here = point(event);
    ctx.lineTo(here.x, here.y);
    ctx.stroke();
    setInk(true);
    setBlank(false);
  };

  const start = (event: PointerEvent<HTMLCanvasElement>) => {
    try {
      event.currentTarget.setPointerCapture(event.pointerId);
    } catch {
      // A pointer that is already gone still leaves the stroke on the sheet.
    }
    const ctx = event.currentTarget.getContext('2d');
    if (!ctx) return;
    drawing.current = true;
    const here = point(event);
    ctx.beginPath();
    ctx.moveTo(here.x, here.y);
    ctx.lineTo(here.x + 0.01, here.y + 0.01);
    ctx.stroke();
    setInk(true);
    setBlank(false);
  };

  const stop = () => {
    drawing.current = false;
  };

  const clear = () => {
    paintPaper();
    setInk(false);
    setBlank(false);
  };

  const useDrawing = () => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
    if (!hasInk(pixels)) {
      setBlank(true);
      return;
    }
    onUse(canvas.toDataURL('image/png'));
  };

  return (
    <div className="space-y-2">
      <canvas
        ref={canvasRef}
        data-testid="signature-pad"
        aria-label={t('profile.signature.pad')}
        className="h-40 w-full touch-none rounded-md border border-border bg-white"
        onPointerDown={start}
        onPointerMove={stroke}
        onPointerUp={stop}
        onPointerCancel={stop}
      />
      {blank && (
        <p className="text-xs text-destructive" data-testid="signature-pad-blank">
          {t('profile.signature.blank')}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <Button type="button" size="sm" variant="outline" disabled={busy} onClick={clear}>
          {t('profile.signature.clear')}
        </Button>
        <Button type="button" size="sm" variant="ghost" disabled={busy} onClick={onCancel}>
          {t('common.cancel')}
        </Button>
        <Button
          type="button"
          size="sm"
          disabled={busy || !ink}
          data-testid="signature-use"
          onClick={useDrawing}
        >
          {t('profile.signature.use')}
        </Button>
      </div>
    </div>
  );
}
