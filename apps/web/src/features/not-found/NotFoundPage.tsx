import { Link } from "@tanstack/react-router";
import { ArrowLeft, Gamepad2 } from "lucide-react";
import { useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "@/shared/ui/button";

// 5×7 dot-matrix glyphs, one string per row ("#" = lit).
const GLYPHS: Record<string, readonly string[]> = {
  "4": ["...#.", "..##.", ".#.#.", "#..#.", "#####", "...#.", "...#."],
  "0": [".###.", "#...#", "#..##", "#.#.#", "##..#", "#...#", ".###."],
};

const ROWS = 7;
const MATRIX = buildMatrix("404");
const COLS = MATRIX[0]?.length ?? 0;

/** Joins glyphs side by side with a one-column gap. */
function buildMatrix(text: string): boolean[][] {
  return Array.from({ length: ROWS }, (_, row) =>
    [...text].flatMap((char, i) => {
      const cells = [...(GLYPHS[char]?.[row] ?? ".....")].map((c) => c === "#");
      return i === 0 ? cells : [false, ...cells];
    }),
  );
}

export function NotFoundPage() {
  const { t } = useTranslation();

  return (
    <main className="relative isolate flex flex-1 flex-col items-center justify-center overflow-hidden px-6 pb-14 text-center">
      <GridFloor />

      <div aria-hidden className="relative w-full max-w-[22rem] sm:max-w-md">
        <div
          className="grid gap-[3px] sm:gap-1"
          style={{ gridTemplateColumns: `repeat(${COLS}, minmax(0, 1fr))` }}
        >
          {MATRIX.flatMap((cells, row) =>
            cells.map((lit, col) => (
              <span
                // biome-ignore lint/suspicious/noArrayIndexKey: static grid, position is identity
                key={`${row}-${col}`}
                className={
                  lit
                    ? "aspect-square rounded-[2px] bg-foreground shadow-[0_0_12px_color-mix(in_oklch,var(--foreground)_35%,transparent)] motion-safe:animate-pixel-on"
                    : "aspect-square rounded-[2px] bg-foreground/[0.06]"
                }
                style={lit ? { animationDelay: `${120 + (row + col) * 28}ms` } : undefined}
              />
            )),
          )}
        </div>
        <div className="pointer-events-none absolute inset-0 overflow-hidden">
          <div className="h-1/3 w-full bg-linear-to-b from-transparent via-background/45 to-transparent motion-safe:animate-scan motion-reduce:hidden" />
        </div>
      </div>

      <h1 className="mt-10 font-heading text-3xl font-semibold tracking-tight sm:text-4xl">
        {t("notFound.title")}
      </h1>
      <p className="mt-3 max-w-sm text-balance text-muted-foreground">
        {t("notFound.description")}
      </p>

      <div className="mt-8 flex flex-col gap-3 sm:flex-row">
        <Button size="lg" className="h-10 px-4" nativeButton={false} render={<Link to="/" />}>
          <ArrowLeft data-icon="inline-start" />
          {t("notFound.home")}
        </Button>
        <Button
          size="lg"
          variant="outline"
          className="h-10 px-4"
          nativeButton={false}
          render={<Link to="/catalog" />}
        >
          <Gamepad2 data-icon="inline-start" />
          {t("notFound.catalog")}
        </Button>
      </div>
    </main>
  );
}

/** Seconds for the floor to advance by one tile. */
const TILE_SECONDS = 2.4;
/** Tile edge in world units; also sets how large the nearest tiles appear. */
const TILE = 0.6;
const LINE_ALPHA = 0.1;

/**
 * Receding perspective grid along the bottom of the page.
 *
 * Drawn on a canvas rather than as a CSS 3D-transformed layer: browsers
 * rasterize huge tilted layers lazily and flash a blurred placeholder while
 * the animation loops.
 */
function GridFloor() {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) {
      return;
    }

    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
    let width = 0;
    let height = 0;
    let frame = 0;

    const draw = (time: number) => {
      const dpr = window.devicePixelRatio || 1;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, width, height);
      if (width === 0 || height === 0) {
        return;
      }

      ctx.strokeStyle = getComputedStyle(canvas).color;
      ctx.globalAlpha = LINE_ALPHA;
      ctx.lineWidth = 1;

      // Camera looks at a floor: the near edge (z = 1) sits on the bottom
      // of the canvas and the horizon (z → ∞) on the top.
      const cx = width / 2;
      const project = (x: number, z: number) => [cx + (x * height) / z, height / z] as const;
      // Past this depth lines are closer together than ~4px.
      const zFar = Math.max(2, Math.sqrt((height * TILE) / 4));
      const phase = reduceMotion.matches ? 0 : ((time / 1000) % TILE_SECONDS) / TILE_SECONDS;

      ctx.beginPath();
      for (let k = 0; ; k++) {
        const z = 1 + (k - phase) * TILE;
        if (z > zFar) break;
        if (z <= 0) continue;
        const y = Math.round(height / z) + 0.5;
        ctx.moveTo(0, y);
        ctx.lineTo(width, y);
      }

      const columns = Math.ceil(width / (2 * TILE * height)) + 1;
      for (let i = -columns; i <= columns; i++) {
        const x = (i + 0.5) * TILE;
        const [nearX, nearY] = project(x, 0.5);
        const [farX, farY] = project(x, zFar);
        ctx.moveTo(nearX, nearY);
        ctx.lineTo(farX, farY);
      }
      ctx.stroke();
    };

    const loop = (time: number) => {
      draw(time);
      frame = reduceMotion.matches ? 0 : requestAnimationFrame(loop);
    };

    const start = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(loop);
    };

    const resize = () => {
      const dpr = window.devicePixelRatio || 1;
      width = canvas.clientWidth;
      height = canvas.clientHeight;
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      draw(performance.now());
    };

    const observer = new ResizeObserver(resize);
    observer.observe(canvas);
    reduceMotion.addEventListener("change", start);
    start();

    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      reduceMotion.removeEventListener("change", start);
    };
  }, []);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden
      className="pointer-events-none absolute inset-x-0 bottom-0 -z-10 h-[45%] w-full text-foreground [mask-image:linear-gradient(to_top,black_10%,transparent)]"
    />
  );
}
