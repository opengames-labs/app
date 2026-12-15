import { mkdir, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { createApp } from "../app/create-app.ts";
import { loadConfig } from "../config/index.ts";

const OUTPUT_PATH = resolve(
  fileURLToPath(new URL("../../generated/openapi.json", import.meta.url)),
);

async function main(): Promise<void> {
  const app = await createApp({
    config: {
      ...loadConfig({ NODE_ENV: "test" }),
      webDistDir: "/non-existent",
    },
  });

  try {
    await app.ready();
    await mkdir(dirname(OUTPUT_PATH), { recursive: true });
    await writeFile(OUTPUT_PATH, `${JSON.stringify(app.swagger(), null, 2)}\n`, "utf8");
  } finally {
    await app.close();
  }
}

await main();
