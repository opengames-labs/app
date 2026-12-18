# OpenGames App

OpenGames App: Node.js/Fastify modular monolith and React platform shell (`ghcr.io/opengames-labs/app`).

Licensed under **AGPL-3.0**.

## Workspace Structure

```text
app/
  .env.example              # Local development environment defaults (copy to .env)
  compose.yaml              # Local backing services (Postgres, Valkey, Garage S3, Mailpit)
  apps/
    server/                 # @opengames-labs/app-server: Fastify modular monolith (strict ESM)
      drizzle/              # Generated Drizzle SQL migrations (shipped in Containerfile)
      src/
        app/                # Composition root, Pino logger, canonical error handler
        config/             # Zod-validated env config injected via DI (loadConfig)
        shared/             # Cross-feature infrastructure (db/, storage/)
        features/           # One vertical slice per domain module (co-located *.test.ts)
          auth/             # Better Auth (admin plugin, host-only cookies) & RBAC guards
          health/           # GET /healthz & GET /readyz probes
          runtime-api/      # Authenticated internal /internal/runtime/v1/* endpoints
          frontend/         # Static serving + SPA fallback for built apps/web/dist
    web/                    # @opengames-labs/app-web — React SPA (Vite, Tailwind v4, shadcn/ui)
      src/
        app/                # App shell, providers (TanStack Query, i18next), TanStack Router
        routes/             # Thin file-based TanStack Router routes delegating to src/features/*
        shared/             # shadcn/ui primitives (ui/), API client, i18n, test setup
        features/           # One vertical slice per UI domain (co-located *.test.tsx)
          health/           # Health status page (/health, live /healthz check)
          home/             # Landing page
          play/             # Game player (debug screen, host bridge)
```

### Feature Conventions

- Each feature exposes its public surface through `index.ts`; features do not import internals from sibling features.
- Configuration lives in top-level `apps/server/src/config/` and is injected into `createApp` / features via typed options rather than cross-imported as a feature.
- Unit and component tests are co-located beside the code they verify (`*.test.ts` / `*.test.tsx`).
- Cross-repository contracts — including canonical error codes, `OpenGamesError`, error envelopes, and health schemas — live in `@opengames-labs/protocol` (`opengames-labs/sdk`).
- Add new shadcn/ui components from the workspace root with `pnpm --filter @opengames-labs/app-web dlx shadcn@latest add <component>` (configured in `apps/web/components.json` to write into `src/shared/ui/`).

## Local Development

```sh
cp .env.example .env        # Local dev defaults matching compose.yaml (loaded via --env-file-if-exists)
docker compose up -d        # Start local Postgres (:5432), Valkey (:6379), Garage S3 (:3900), and Mailpit (:1025 / :8025)
pnpm install --frozen-lockfile
pnpm db:migrate             # Apply Drizzle SQL migrations
pnpm dev                    # Run Fastify (tsx watch, :6490) and Vite dev server (:5173) in parallel
```

Production backing services are managed in `opengames-labs/deployments`.

## Prerequisites

- Node.js `>= 26`
- `pnpm@12.26.0`

## Commands

Run workspace commands from the repository root (or prefix with `pnpm -w` from inside `apps/*`):

```sh
pnpm install --frozen-lockfile
pnpm dev              # Run Fastify (tsx watch, :6490) and Vite dev server (:5173) in parallel
pnpm build            # Build React SPA (apps/web/dist) and Fastify server (apps/server/dist)
pnpm openapi:generate # Export OpenAPI JSON from Fastify + generate typed web API schema
pnpm db:generate      # Generate Drizzle SQL migrations from apps/server/src/shared/db/schema
pnpm db:migrate       # Apply pending Drizzle SQL migrations to DATABASE_URL
pnpm typecheck        # Strict TypeScript checks across all workspace apps
pnpm lint             # Biome lint
pnpm format:check     # Biome format verification
pnpm check            # Combined Biome lint + format + import sorting
pnpm test             # Run server (Node) and web (jsdom) Vitest suites
pnpm version:bump patch # Bump both server and web package versions (patch | minor | major | X.Y.Z)
```

## Container

```sh
docker build -f Containerfile -t opengames-app .
docker run --rm -p 6490:6490 --read-only --cap-drop=ALL --security-opt=no-new-privileges:true opengames-app
```
