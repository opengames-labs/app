import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { initWasm, Resvg } from "@resvg/resvg-wasm";
import jpeg from "jpeg-js";

export type RasterFormat = "jpeg" | "png";

const JPEG_QUALITY = 90;
/** JPEG has no alpha channel, so transparent areas are flattened onto this colour. */
const JPEG_BACKGROUND = "#ffffff";

let wasmReady: Promise<void> | undefined;

// WASM rather than a native addon: the Containerfile builds on $BUILDPLATFORM and copies
// node_modules into the runtime image, so native binaries could target the wrong arch.
function ensureWasm(): Promise<void> {
  wasmReady ??= (async () => {
    const require = createRequire(import.meta.url);
    const wasmPath = require.resolve("@resvg/resvg-wasm/index_bg.wasm");
    await initWasm(await readFile(wasmPath));
  })().catch((error: unknown) => {
    wasmReady = undefined; // allow a retry on the next request
    throw error;
  });
  return wasmReady;
}

/** Rasterizes an SVG to a square `size`×`size` image. */
export async function rasterizeSvg(
  svg: string,
  size: number,
  format: RasterFormat,
): Promise<Buffer> {
  await ensureWasm();

  const resvg = new Resvg(svg, {
    fitTo: { mode: "width", value: size },
    ...(format === "jpeg" ? { background: JPEG_BACKGROUND } : {}),
  });
  const image = resvg.render();
  try {
    if (format === "png") {
      return Buffer.from(image.asPng());
    }
    const { data } = jpeg.encode(
      { data: image.pixels, width: image.width, height: image.height },
      JPEG_QUALITY,
    );
    return Buffer.from(data);
  } finally {
    image.free();
    resvg.free();
  }
}
