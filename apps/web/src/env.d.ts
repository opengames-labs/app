interface ImportMetaEnv {
  /** Comma-separated admin emails, injected from the workspace `.env` by `vite.config.ts`. */
  readonly ADMIN_EMAILS?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
