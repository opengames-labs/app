import type { FastifyPluginAsync } from "fastify";
import type { AuthInstance } from "./auth-instance.ts";
import { createBetterAuthRouteHandler } from "./handler.ts";

export { type AuthInstance, createAuth } from "./auth-instance.ts";
export {
  type AuthGuards,
  type AuthUser,
  createAuthGuards,
  type UserRole,
} from "./guards.ts";

export interface AuthFeatureOptions {
  auth?: AuthInstance | undefined;
  appOrigin: string;
}

export const authFeature: FastifyPluginAsync<AuthFeatureOptions> = async (app, options) => {
  const betterAuthHandler = createBetterAuthRouteHandler(options.auth, options.appOrigin);

  app.all("/api/auth/*", { schema: { hide: true } }, betterAuthHandler);
};
