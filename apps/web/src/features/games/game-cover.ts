import { mix, prngFromHash, SOFT_PALETTE, seedHash } from "@/shared/lib/blob-avatar";

// Fallback artwork for games whose catalog names no `coverImage` (or whose image fails to load).

const WIDTH = 160;
const HEIGHT = 100;
const PAPER = "#FBF8F4";

/**
 * A soft abstract cover (16:10) derived from a game's source, so the same repository
 * always gets the same picture: a two-tone gradient with a few overlapping circles.
 */
export function gameCover(source: string): string {
  const hash = seedHash(source.trim().toLowerCase());
  const rand = prngFromHash(hash);
  const between = (lo: number, hi: number) => lo + rand() * (hi - lo);

  const first = Math.floor(rand() * SOFT_PALETTE.length);
  const offset = 1 + Math.floor(rand() * (SOFT_PALETTE.length - 1)); // never the same colour twice
  const a = SOFT_PALETTE[first] as string;
  const b = SOFT_PALETTE[(first + offset) % SOFT_PALETTE.length] as string;

  const angle = rand() * Math.PI * 2;
  const dx = Math.cos(angle) / 2;
  const dy = Math.sin(angle) / 2;
  const id = `gc${hash.slice(0, 10)}`;
  const gradient =
    `<defs><linearGradient id="${id}" x1="${f(0.5 - dx)}" y1="${f(0.5 - dy)}" x2="${f(0.5 + dx)}" y2="${f(0.5 + dy)}">` +
    `<stop offset="0" stop-color="${mix(a, PAPER, 0.55)}"/>` +
    `<stop offset="1" stop-color="${mix(b, PAPER, 0.3)}"/>` +
    `</linearGradient></defs>`;

  const count = 3 + Math.floor(rand() * 3); // 3–5 circles
  let circles = "";
  for (let i = 0; i < count; i++) {
    const colour = rand() < 0.5 ? a : b;
    circles +=
      `<circle cx="${f(between(0, WIDTH))}" cy="${f(between(0, HEIGHT))}" r="${f(between(14, 46))}" ` +
      `fill="${mix(colour, "#1E1B1A", between(0, 0.25))}" opacity="${f(between(0.3, 0.6))}"/>`;
  }

  return (
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${WIDTH} ${HEIGHT}" preserveAspectRatio="xMidYMid slice">` +
    `${gradient}<rect width="${WIDTH}" height="${HEIGHT}" fill="url(#${id})"/>${circles}</svg>`
  );
}

/** The cover as a data: URI, usable directly in <img src>. */
export function gameCoverDataUri(source: string): string {
  return `data:image/svg+xml;utf8,${encodeURIComponent(gameCover(source))}`;
}

const f = (n: number) => (Math.round(n * 100) / 100).toString();
