import { Eraser, Undo2, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/client/components/ui/button";
import { Label } from "@/client/components/ui/label";

interface Stroke {
  size: number;
  points: [number, number][];
}

export interface MaskApi {
  /** The painted area as a black-and-white PNG at the image's size, or null when nothing is painted. */
  toMask: () => Promise<Blob | null>;
}

/**
 * Paint over part of an image with a round brush. Strokes are kept in the
 * image's own pixels, so the mask matches it whatever size it's shown at.
 */
export function MaskEditor({
  src,
  width,
  height,
  apiRef,
}: {
  src: string;
  width: number;
  height: number;
  apiRef: React.RefObject<MaskApi | null>;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [strokes, setStrokes] = useState<Stroke[]>([]);
  const [brush, setBrush] = useState(() => Math.max(4, Math.round(Math.min(width, height) / 12)));
  const drawing = useRef<Stroke | null>(null);

  apiRef.current = {
    toMask: async () => {
      if (strokes.length === 0) return null;
      const mask = document.createElement("canvas");
      mask.width = width;
      mask.height = height;
      const ctx = mask.getContext("2d")!;
      ctx.fillStyle = "black";
      ctx.fillRect(0, 0, width, height);
      paint(ctx, strokes, "white");
      return new Promise((resolve) => mask.toBlob(resolve, "image/png"));
    },
  };

  useEffect(() => {
    const node = canvas.current;
    if (!node) return;
    const ctx = node.getContext("2d")!;
    ctx.clearRect(0, 0, width, height);
    ctx.globalAlpha = 0.5;
    paint(ctx, strokes, getComputedStyle(node).color);
  }, [strokes, width, height]);

  function point(event: React.PointerEvent<HTMLCanvasElement>): [number, number] {
    const box = event.currentTarget.getBoundingClientRect();
    return [
      ((event.clientX - box.left) / box.width) * width,
      ((event.clientY - box.top) / box.height) * height,
    ];
  }

  return (
    <div className="space-y-3">
      <div className="relative mx-auto w-fit max-w-full overflow-hidden rounded-lg border border-border bg-muted">
        <img src={src} alt="" className="block max-h-[50vh] max-w-full select-none" draggable={false} />
        <canvas
          ref={canvas}
          width={width}
          height={height}
          data-testid="mask-canvas"
          aria-label="Paint the area to change"
          className="absolute inset-0 size-full cursor-crosshair touch-none text-primary"
          onPointerDown={(event) => {
            event.currentTarget.setPointerCapture(event.pointerId);
            drawing.current = { size: brush, points: [point(event)] };
            setStrokes((all) => [...all, drawing.current!]);
          }}
          onPointerMove={(event) => {
            const stroke = drawing.current;
            if (!stroke) return;
            stroke.points.push(point(event));
            setStrokes((all) => [...all.slice(0, -1), { ...stroke }]);
          }}
          onPointerUp={() => {
            drawing.current = null;
          }}
        />
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <Label className="flex items-center gap-2">
          <Eraser className="size-4 text-muted-foreground" aria-hidden />
          Brush
          <input
            type="range"
            min={2}
            max={Math.max(8, Math.round(Math.min(width, height) / 3))}
            value={brush}
            data-testid="brush-size"
            className="accent-primary"
            onChange={(event) => setBrush(Number(event.target.value))}
          />
          <span className="w-14 text-xs text-muted-foreground tabular-nums">{brush} px</span>
        </Label>
        <Button
          variant="outline"
          size="sm"
          data-testid="undo-stroke"
          disabled={strokes.length === 0}
          onClick={() => setStrokes((all) => all.slice(0, -1))}
        >
          <Undo2 data-icon="inline-start" />
          Undo
        </Button>
        <Button
          variant="outline"
          size="sm"
          data-testid="clear-strokes"
          disabled={strokes.length === 0}
          onClick={() => setStrokes([])}
        >
          <X data-icon="inline-start" />
          Clear
        </Button>
      </div>
    </div>
  );
}

function paint(ctx: CanvasRenderingContext2D, strokes: Stroke[], color: string) {
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  for (const stroke of strokes) {
    ctx.lineWidth = stroke.size;
    const [first, ...rest] = stroke.points;
    if (!first) continue;
    ctx.beginPath();
    ctx.arc(first[0], first[1], stroke.size / 2, 0, Math.PI * 2);
    ctx.fill();
    if (rest.length === 0) continue;
    ctx.beginPath();
    ctx.moveTo(first[0], first[1]);
    for (const [x, y] of rest) ctx.lineTo(x, y);
    ctx.stroke();
  }
}
