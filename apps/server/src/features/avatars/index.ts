import type { FastifyPluginAsync } from "fastify";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import { z } from "zod";
import { blobAvatarFromHash, normalizeEmail, seedHash } from "./blob-avatar.ts";
import { rasterizeSvg } from "./render.ts";

const CONTENT_TYPES = {
  jpeg: "image/jpeg",
  png: "image/png",
  svg: "image/svg+xml",
} as const;

const avatarQuerySchema = z
  .object({
    email: z.string().trim().min(1).max(320).optional().describe("The user's email address."),
    hash: z
      .string()
      .regex(/^[0-9a-fA-F]{64}$/, "Must be a 64-character hex SHA-256 digest.")
      .optional()
      .describe(
        "SHA-256 hex digest of the trimmed, lowercased email. Use this instead of `email` to keep the address out of URLs.",
      ),
    size: z.coerce
      .number()
      .int()
      .min(16)
      .max(1024)
      .default(256)
      .describe("Width and height in pixels."),
    format: z.enum(["jpeg", "png", "svg"]).default("jpeg"),
    variant: z.enum(["icon", "squircle"]).default("icon"),
  })
  .refine((query) => (query.email === undefined) !== (query.hash === undefined), {
    message: "Provide exactly one of `email` or `hash`.",
    path: ["email"],
  });

export const avatarsFeature: FastifyPluginAsync = async (app) => {
  app.withTypeProvider<ZodTypeProvider>().get(
    "/api/v1/avatars",
    {
      // Request logs would otherwise record the email address from the query string.
      logLevel: "warn",
      schema: {
        tags: ["avatars"],
        summary: "Render a user's generated avatar",
        description:
          "Returns the same deterministic avatar the web app shows for a user, as an image. CORS-enabled so game iframes on another origin can load it.",
        querystring: avatarQuerySchema,
      },
    },
    async (request, reply) => {
      const { email, hash, size, format, variant } = request.query;
      const seed = hash ? hash.toLowerCase() : seedHash(normalizeEmail(email ?? ""));

      const svg = blobAvatarFromHash(seed, { size, variant });
      const body = format === "svg" ? svg : await rasterizeSvg(svg, size, format);

      return reply
        .header("Content-Type", CONTENT_TYPES[format])
        .header("Cache-Control", "public, max-age=86400")
        .header("Access-Control-Allow-Origin", "*")
        .header("Cross-Origin-Resource-Policy", "cross-origin")
        .header("X-Content-Type-Options", "nosniff")
        .send(body);
    },
  );
};
