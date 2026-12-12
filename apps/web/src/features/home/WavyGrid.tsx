const WIDTH = 1600;
const HEIGHT = 520;
/** Distance between sampled points along each line, in viewBox units. */
const SAMPLE = 16;

/** Smooth, deterministic displacement field that bends the grid. */
function warp(x: number, y: number): [number, number] {
  const swell = 0.55 + 0.45 * Math.sin(x * 0.0021 + 0.6);
  const dx =
    22 * Math.sin(x * 0.0042 + y * 0.011 + 1.3) + 7 * Math.sin(x * 0.012 - y * 0.008 + 0.4);
  const dy =
    swell * 42 * Math.sin(x * 0.0047 + y * 0.004 + 0.8) + 9 * Math.sin(x * 0.013 + y * 0.009 + 2.1);
  return [dx, dy];
}

/** Uneven steps that drift between narrow and wide, growing towards the bottom when `grow` > 0. */
function positions(length: number, base: number, jitter: number, phase: number, grow = 0) {
  const result: number[] = [];
  for (let i = 0, at = -base; at < length + base; i++) {
    result.push(at);
    at += base + jitter * Math.sin(i * 0.9 + phase) + grow * i;
  }
  return result;
}

function toPath(points: [number, number][]): string {
  return points
    .map(([x, y], i) => `${i === 0 ? "M" : "L"}${x.toFixed(1)} ${y.toFixed(1)}`)
    .join("");
}

function buildLines() {
  const lines: { d: string; opacity: number }[] = [];
  const opacity = (i: number) => 0.09 + 0.07 * (0.5 + 0.5 * Math.sin(i * 1.7 + 0.3));

  positions(HEIGHT, 30, 8, 0.5, 1.6).forEach((y, i) => {
    const points: [number, number][] = [];
    for (let x = -SAMPLE; x <= WIDTH + SAMPLE; x += SAMPLE) {
      const [dx, dy] = warp(x, y);
      points.push([x + dx, y + dy]);
    }
    lines.push({ d: toPath(points), opacity: opacity(i) });
  });

  positions(WIDTH, 54, 16, 2.2).forEach((x, i) => {
    const points: [number, number][] = [];
    for (let y = -SAMPLE * 3; y <= HEIGHT + SAMPLE * 3; y += SAMPLE) {
      const [dx, dy] = warp(x, y);
      points.push([x + dx, y + dy]);
    }
    lines.push({ d: toPath(points), opacity: opacity(i + 7) });
  });

  return lines;
}

const LINES = buildLines();

/** Subtle warped grid that fills part of the lower half of the page. */
export function WavyGrid() {
  return (
    <svg
      aria-hidden
      viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
      preserveAspectRatio="none"
      className="pointer-events-none absolute inset-x-0 bottom-0 -z-10 h-[42%] w-full text-foreground [mask-image:radial-gradient(ellipse_70%_100%_at_55%_100%,black_25%,transparent_75%)]"
    >
      <g fill="none" stroke="currentColor" strokeWidth={1} vectorEffect="non-scaling-stroke">
        {LINES.map((line) => (
          <path
            key={line.d}
            d={line.d}
            strokeOpacity={line.opacity}
            vectorEffect="non-scaling-stroke"
          />
        ))}
      </g>
    </svg>
  );
}
