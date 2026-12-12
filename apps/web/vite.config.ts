import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import tailwindcss from "@tailwindcss/vite";
import { tanstackRouter } from "@tanstack/router-plugin/vite";
import react from "@vitejs/plugin-react";
import { defineConfig, loadEnv } from "vite";

const workspaceRoot = resolve(fileURLToPath(new URL("../..", import.meta.url)));
const srcDir = resolve(fileURLToPath(new URL("./src", import.meta.url)));
const DEFAULT_SERVER_PORT = "6490";

// https://vite.dev/config/
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, workspaceRoot, "");
  const apiOrigin = `http://127.0.0.1:${env.PORT || DEFAULT_SERVER_PORT}`;

  return {
    plugins: [
      // TanStack Router plugin must be registered before the React plugin.
      tanstackRouter({
        target: "react",
        autoCodeSplitting: true,
      }),
      react(),
      tailwindcss(),
    ],
    define: {
      "import.meta.env.ADMIN_EMAILS": JSON.stringify(env.ADMIN_EMAILS ?? ""),
    },
    resolve: {
      alias: {
        "@": srcDir,
      },
    },
    server: {
      host: "127.0.0.1",
      proxy: {
        "/api": apiOrigin,
        "/healthz": apiOrigin,
        "/readyz": apiOrigin,
        "/socket.io": {
          target: apiOrigin,
          ws: true,
        },
        "/ws": {
          target: apiOrigin,
          ws: true,
        },
      },
    },
  };
});
