import { Link } from "@tanstack/react-router";
import { ArrowLeft } from "lucide-react";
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
      <div
        aria-hidden
        className="pointer-events-none absolute inset-x-0 bottom-0 -z-10 h-[45%] w-full bg-foreground [mask-composite:intersect] [mask-image:url(/grid-floor.svg),linear-gradient(to_top,black_10%,transparent)] [mask-position:bottom] [mask-repeat:no-repeat] [mask-size:auto_100%,100%_100%]"
      />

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
      </div>
    </main>
  );
}
