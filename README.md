# OpenGames App

OpenGames App: Node.js/Fastify modular monolith and React platform shell (`ghcr.io/opengames-labs/app`).

Licensed under **AGPL-3.0**.

## Workspace Structure

```text
app/
  .env.example              # Local development environment defaults (copy to .env)
  apps/
    server/                 # @opengames-labs/app-server — Fastify modular monolith (strict ESM)
      src/
        app/                # Composition root, Pino logger, canonical error handler
        config/             # Zod-validated env config injected via DI (loadConfig)
        features/           # One vertical slice per domain module (co-located *.test.ts)
          health/           # GET /healthz & GET /readyz probes
          frontend/         # Static serving + SPA fallback for built apps/web/dist
          placeholder/      # Example vertical slice showing the feature plugin pattern
    web/                    # @opengames-labs/app-web — React SPA (Vite, Tailwind v4, shadcn/ui)
      src/
        app/                # App shell, providers (TanStack Query, i18next), TanStack Router
        routes/             # Thin file-based TanStack Router routes delegating to src/features/*
        shared/             # shadcn/ui primitives (ui/), API client, i18n, test setup
        features/           # One vertical slice per UI domain (co-located *.test.tsx)
          health/           # Temporary health status page + live /healthz check
```

### Feature Conventions

- Each feature exposes its public surface through `index.ts`; features do not import internals from sibling features.
- Configuration lives in top-level `apps/server/src/config/` and is injected into `createApp` / features via typed options rather than cross-imported as a feature.
- Unit and component tests are co-located beside the code they verify (`*.test.ts` / `*.test.tsx`).
- Cross-repository contracts — including canonical error codes, `OpenGamesError`, error envelopes, and health schemas — live in `@opengames-labs/protocol` (`opengames-labs/sdk`).
- Add new shadcn/ui components from the workspace root with `pnpm --filter @opengames-labs/app-web dlx shadcn@latest add <component>` (configured in `apps/web/components.json` to write into `src/shared/ui/`).

## Local Development

```sh
cp .env.example .env        # Optional: customize local server env vars (loaded natively via --env-file-if-exists)
pnpm install --frozen-lockfile
pnpm dev                    # Run Fastify (tsx watch, :8080) and Vite dev server (:5173) in parallel
```

Backing services (PostgreSQL, Valkey, Garage) are managed in `opengames-labs/deployments`.

## Prerequisites

- Node.js `>= 26`
- `pnpm@12.26.0`

## Commands

Run workspace commands from the repository root (or prefix with `pnpm -w` from inside `apps/*`):

```sh
pnpm install --frozen-lockfile
pnpm dev              # Run Fastify (tsx watch, :8080) and Vite dev server (:5173) in parallel
pnpm build            # Build React SPA (apps/web/dist) and Fastify server (apps/server/dist)
pnpm openapi:generate # Export OpenAPI JSON from Fastify + generate typed web API schema
pnpm typecheck        # Strict TypeScript checks across all workspace apps
pnpm lint             # Biome lint
pnpm format:check     # Biome format verification
pnpm check            # Combined Biome lint + format + import sorting
pnpm test             # Run server (Node) and web (jsdom) Vitest suites
```

## Container

```sh
docker build -f Containerfile -t opengames-app .
docker run --rm -p 8080:8080 --read-only --cap-drop=ALL --security-opt=no-new-privileges:true opengames-app
```
