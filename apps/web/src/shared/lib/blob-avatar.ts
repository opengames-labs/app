// The generator lives in the server so that `GET /api/v1/avatars` renders exactly the
// avatar the web app draws. It is pure (no Node APIs), so the web app imports it directly.
export * from "../../../../server/src/features/avatars/blob-avatar.ts";
