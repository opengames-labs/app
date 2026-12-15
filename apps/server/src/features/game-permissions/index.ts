import { gameIdSchema, gamePermissionIdSchema } from "@opengames-labs/protocol";
import type { FastifyPluginAsync } from "fastify";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import { z } from "zod";

// TODO: MOCK. Grants live in this process's memory: they're lost on restart and aren't shared
// between instances. There's no authentication either, so anyone can read or change anyone's
// grants. The server also doesn't know which permissions a game declares (installed games are
// still a browser-side mock), so any well-formed id is accepted. Replace with a database table
// keyed by account and game, writable by admins only, once accounts and installs live here.

const emailSchema = z.string().trim().toLowerCase().min(1).max(320);

const paramsSchema = z.object({ gameId: gameIdSchema });

const gamePermissionsSchema = z.object({
  gameId: gameIdSchema,
  email: z.string(),
  permissions: z
    .array(gamePermissionIdSchema)
    .describe("Ids from the game's editablePermissions that this user has been granted."),
});

export type GamePermissionsResponse = z.infer<typeof gamePermissionsSchema>;

export const gamePermissionsFeature: FastifyPluginAsync = async (app) => {
  const grants = new Map<string, readonly string[]>();
  const keyOf = (gameId: string, email: string) => `${gameId}\n${email}`;

  const typedApp = app.withTypeProvider<ZodTypeProvider>();

  typedApp.get(
    "/api/v1/games/:gameId/permissions",
    {
      logLevel: "warn", // keeps the email in the query string out of request logs
      schema: {
        tags: ["game-permissions"],
        summary: "Get a user's permissions for a game (mock)",
        description:
          "MOCK: in-memory and unauthenticated. Returns the editable permissions granted to the user for the game; an empty list when there are none.",
        params: paramsSchema,
        querystring: z.object({ email: emailSchema }),
        response: { 200: gamePermissionsSchema },
      },
    },
    async (request) => {
      const { gameId } = request.params;
      const { email } = request.query;
      return { gameId, email, permissions: [...(grants.get(keyOf(gameId, email)) ?? [])] };
    },
  );

  typedApp.put(
    "/api/v1/games/:gameId/permissions",
    {
      logLevel: "warn",
      schema: {
        tags: ["game-permissions"],
        summary: "Replace a user's permissions for a game (mock)",
        description:
          "MOCK: in-memory and unauthenticated. Replaces the permissions granted to the user for the game.",
        params: paramsSchema,
        body: z.object({
          email: emailSchema,
          permissions: z.array(gamePermissionIdSchema).max(64),
        }),
        response: { 200: gamePermissionsSchema },
      },
    },
    async (request) => {
      const { gameId } = request.params;
      const { email } = request.body;
      const permissions = [...new Set(request.body.permissions)];
      const key = keyOf(gameId, email);
      if (permissions.length === 0) {
        grants.delete(key);
      } else {
        grants.set(key, permissions);
      }
      return { gameId, email, permissions };
    },
  );
};
