/**
 * Deterministic avatars derived from an email address.
 *
 * email → normalize (trim + lowercase) → SHA-256 → 128-bit seed → sfc32 PRNG
 *       → colour, wobbly blob shape, eye style, glance direction.
 */

import { sha256 } from "@noble/hashes/sha2.js";
import { bytesToHex, utf8ToBytes } from "@noble/hashes/utils.js";

export type BlobAvatarVariant = "icon" | "squircle";

export interface BlobAvatarOptions {
  size?: number;
  palette?: readonly string[];
  /** Defaults to `icon`. */
  variant?: BlobAvatarVariant;
}

export const SOFT_PALETTE = [
  "#6FA8A0",
  "#A47E6B",
  "#9AAE8C",
  "#D29E9A",
  "#A89BC4",
  "#D2B48C",
  "#7F9BB8",
  "#E0A587",
  "#B97E6A",
  "#8FC4AE",
  "#B88CA6",
  "#6C93A8",
] as const;

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

export function blobAvatar(
  email: string,
  opts: BlobAvatarOptions = {},
): string {
  return blobAvatarFromHash(seedHash(normalizeEmail(email)), opts);
}

export function blobAvatarDataUri(
  email: string,
  opts: BlobAvatarOptions = {},
): string {
  return `data:image/svg+xml;utf8,${encodeURIComponent(blobAvatar(email, opts))}`;
}

export function blobAvatarFromHash(
  hash: string,
  opts: BlobAvatarOptions = {},
): string {
  const { size, palette = SOFT_PALETTE, variant = "icon" } = opts;
  const rand = prngFromHash(hash);
  const pick = <T>(xs: readonly T[]): T =>
    xs[Math.floor(rand() * xs.length)] as T;
  const between = (lo: number, hi: number) => lo + rand() * (hi - lo);

  // --- colour -------------------------------------------------------
  const body = pick(palette);
  const bg = mix(body, "#FBF8F4", 0.84);
  const sheen = mix(body, "#FFFFFF", 0.22);
  const ink = mix(body, "#1E1B1A", 0.86);
  const lid = mix(body, "#1E1B1A", 0.12);
  const sclera = "#FFFDF9";

  // --- shape --------------------------------------------------------
  // r_i = R · (1 + a · (u_i − 0.5)), u_i ∈ [0,1)
  const cx = 50;
  const cy = 51;
  const R = 35; // base radius (viewBox is 100×100)
  const a = between(0.14, 0.24); // wobble amplitude
  const N = 6 + Math.floor(rand() * 3); // 6–8 control points
  const rot = rand() * Math.PI * 2;
  const step = (Math.PI * 2) / N;
  const pts: Point[] = [];
  for (let i = 0; i < N; i++) {
    const t = rot + i * step + (rand() - 0.5) * step * 0.2;
    const r = R * (1 + a * (rand() - 0.5));
    pts.push([cx + Math.cos(t) * r, cy + Math.sin(t) * r]);
  }
  const blobPath = closedCurve(pts);

  // --- eyes ---------------------------------------------------------
  const Rmin = R * (1 - a / 2);
  const e = Rmin * between(0.2, 0.25); // eye radius
  const s = Rmin * between(0.31, 0.37); // half the distance between eyes
  const ey = cy - R * between(0.06, 0.14); // slightly above centre
  const look = rand() * Math.PI * 2; // glance direction
  const lookAmt = rand() < 0.25 ? 0 : between(0.35, 1); // some look straight ahead
  const style = weighted<EyeStyle>(rand(), [
    ["round", 0.34],
    ["oval", 0.26],
    ["dot", 0.2],
    ["happy", 0.1],
    ["sleepy", 0.1],
  ]);
  const eyes = [cx - s, cx + s]
    .map((x) => eye(style, x, ey, e, look, lookAmt, { sclera, ink, lid }))
    .join("");

  // --- assemble -----------------------------------------------------
  const id = `ba${hash.slice(0, 10)}`;
  const dims = size ? ` width="${size}" height="${size}"` : "";
  const gradient =
    `<defs><radialGradient id="${id}" cx="0.35" cy="0.28" r="0.8">` +
    `<stop offset="0" stop-color="${sheen}"/><stop offset="1" stop-color="${body}"/>` +
    `</radialGradient></defs>`;
  const blob = `<path d="${blobPath}" fill="url(#${id})"/>${eyes}`;

  if (variant === "squircle") {
    return (
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"${dims}>` +
      gradient +
      `<rect width="100" height="100" rx="24" fill="${bg}"/>` + // soft squircle
      `<ellipse cx="${cx}" cy="${f(cy + R * 1.1)}" rx="${f(R * 0.62)}" ry="${f(R * 0.07)}" fill="${ink}" opacity="0.08"/>` + // contact shadow
      blob +
      `</svg>`
    );
  }

  // No background, no shadow. The viewBox is cropped to the blob's maximum
  // extent (R·(1 + a_max/2) ≈ 39 around (50, 51)), so the icon fills its box.
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="8 9 84 84"${dims}>${gradient}${blob}</svg>`;
}

/* ------------------------------------------------------------------ */
/* Eyes                                                                */
/* ------------------------------------------------------------------ */

type Point = [number, number];
type EyeStyle = "round" | "oval" | "dot" | "happy" | "sleepy";
interface EyeColors {
  sclera: string;
  ink: string;
  lid: string;
}

function eye(
  style: EyeStyle,
  x: number,
  y: number,
  e: number,
  look: number,
  amt: number,
  c: EyeColors,
): string {
  const lx = Math.cos(look) * amt;
  const ly = Math.sin(look) * amt;

  switch (style) {
    case "round": {
      const pr = e * 0.55;
      const m = e - pr - e * 0.08; // pupil stays inside the white
      const px = x + lx * m;
      const py = y + ly * m;
      return (
        `<circle cx="${f(x)}" cy="${f(y)}" r="${f(e)}" fill="${c.sclera}"/>` +
        `<circle cx="${f(px)}" cy="${f(py)}" r="${f(pr)}" fill="${c.ink}"/>` +
        highlight(px, py, pr)
      );
    }
    case "oval": {
      const rx = e * 0.82;
      const ry = e * 1.12;
      const prx = rx * 0.6;
      const pry = ry * 0.6;
      const px = x + lx * (rx - prx - e * 0.06);
      const py = y + ly * (ry - pry - e * 0.06);
      return (
        `<ellipse cx="${f(x)}" cy="${f(y)}" rx="${f(rx)}" ry="${f(ry)}" fill="${c.sclera}"/>` +
        `<ellipse cx="${f(px)}" cy="${f(py)}" rx="${f(prx)}" ry="${f(pry)}" fill="${c.ink}"/>` +
        highlight(px, py, prx)
      );
    }
    case "dot": {
      const rx = e * 0.5;
      const ry = e * 0.64;
      const px = x + lx * e * 0.15;
      const py = y + ly * e * 0.15;
      return (
        `<ellipse cx="${f(px)}" cy="${f(py)}" rx="${f(rx)}" ry="${f(ry)}" fill="${c.ink}"/>` +
        highlight(px, py, rx)
      );
    }
    case "happy": {
      // closed, smiling eyes: ^ ^
      const w = e * 0.85;
      return (
        `<path d="M${f(x - w)} ${f(y + e * 0.25)}Q${f(x)} ${f(y - e * 0.95)} ${f(x + w)} ${f(y + e * 0.25)}" ` +
        `fill="none" stroke="${c.ink}" stroke-width="${f(e * 0.36)}" stroke-linecap="round"/>`
      );
    }
    case "sleepy": {
      // half-closed lid over the top half of the eye
      const pr = e * 0.5;
      const px = x + lx * (e - pr - e * 0.1);
      const py = y + e * 0.32;
      return (
        `<circle cx="${f(x)}" cy="${f(y)}" r="${f(e)}" fill="${c.sclera}"/>` +
        `<circle cx="${f(px)}" cy="${f(py)}" r="${f(pr)}" fill="${c.ink}"/>` +
        `<path d="M${f(x - e - 0.3)} ${f(y)}A${f(e + 0.3)} ${f(e + 0.3)} 0 0 1 ${f(x + e + 0.3)} ${f(y)}Z" fill="${c.lid}"/>` +
        `<path d="M${f(x - e)} ${f(y)}L${f(x + e)} ${f(y)}" stroke="${c.ink}" stroke-width="${f(e * 0.2)}" stroke-linecap="round"/>`
      );
    }
  }
}

/** Small specular dot top-left of the pupil — makes the eyes read as "alive". */
function highlight(px: number, py: number, pr: number): string {
  return `<circle cx="${f(px - pr * 0.38)}" cy="${f(py - pr * 0.4)}" r="${f(pr * 0.34)}" fill="#FFFFFF"/>`;
}

/* ------------------------------------------------------------------ */
/* Geometry & colour helpers                                           */
/* ------------------------------------------------------------------ */

/** Closed Catmull-Rom spline through the points, as cubic Bézier SVG path data. */
function closedCurve(p: Point[]): string {
  const n = p.length;
  const at = (i: number): Point => p[(i + n) % n] as Point;
  const [startX, startY] = at(0);
  let d = `M${f(startX)} ${f(startY)}`;
  for (let i = 0; i < n; i++) {
    const p0 = at(i - 1);
    const p1 = at(i);
    const p2 = at(i + 1);
    const p3 = at(i + 2);
    const c1x = p1[0] + (p2[0] - p0[0]) / 6;
    const c1y = p1[1] + (p2[1] - p0[1]) / 6;
    const c2x = p2[0] - (p3[0] - p1[0]) / 6;
    const c2y = p2[1] - (p3[1] - p1[1]) / 6;
    d += `C${f(c1x)} ${f(c1y)} ${f(c2x)} ${f(c2y)} ${f(p2[0])} ${f(p2[1])}`;
  }
  return `${d}Z`;
}

/** Linear mix of two hex colours; t = 0 → a, t = 1 → b. */
export function mix(a: string, b: string, t: number): string {
  const pa = Number.parseInt(a.slice(1), 16);
  const pb = Number.parseInt(b.slice(1), 16);
  const ch = (shift: number) => {
    const x = (pa >> shift) & 255;
    const y = (pb >> shift) & 255;
    return Math.round(x + (y - x) * t);
  };
  return `#${((1 << 24) | (ch(16) << 16) | (ch(8) << 8) | ch(0)).toString(16).slice(1)}`;
}

function weighted<T>(u: number, table: [T, number][]): T {
  let rest = u;
  for (const [value, weight] of table) {
    rest -= weight;
    if (rest < 0) return value;
  }
  return (table[table.length - 1] as [T, number])[0];
}

const f = (n: number) => (Math.round(n * 100) / 100).toString();

/* ------------------------------------------------------------------ */
/* Hash → PRNG                                                         */
/* ------------------------------------------------------------------ */

/** sfc32 seeded with the first 128 bits of the hash. */
export function prngFromHash(hex: string): () => number {
  let a = Number.parseInt(hex.slice(0, 8), 16) | 0;
  let b = Number.parseInt(hex.slice(8, 16), 16) | 0;
  let c = Number.parseInt(hex.slice(16, 24), 16) | 0;
  let d = Number.parseInt(hex.slice(24, 32), 16) | 0;
  const next = () => {
    const t = (((a + b) | 0) + d) | 0;
    d = (d + 1) | 0;
    a = b ^ (b >>> 9);
    b = (c + (c << 3)) | 0;
    c = (c << 21) | (c >>> 11);
    c = (c + t) | 0;
    return (t >>> 0) / 4294967296;
  };
  for (let i = 0; i < 12; i++) next(); // warm-up
  return next;
}

export function seedHash(input: string): string {
  return bytesToHex(sha256(utf8ToBytes(input)));
}
