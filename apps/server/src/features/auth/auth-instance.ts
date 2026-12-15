import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { admin } from "better-auth/plugins";
import { adminAc, userAc } from "better-auth/plugins/admin/access";
import type { Database } from "../../shared/db/client.ts";
import * as schema from "../../shared/db/schema/index.ts";

export interface CreateAuthOptions {
  db: Database;
  appOrigin: string;
  secret: string;
}

export function createAuth(options: CreateAuthOptions) {
  const { db, appOrigin, secret } = options;
  const isSecureOrigin = appOrigin.startsWith("https://");

  return betterAuth({
    database: drizzleAdapter(db, {
      provider: "pg",
      schema: {
        user: schema.user,
        session: schema.session,
        account: schema.account,
        verification: schema.verification,
      },
    }),
    baseURL: appOrigin,
    basePath: "/api/auth",
    secret,
    emailAndPassword: {
      enabled: true,
    },
    plugins: [
      admin({
        roles: {
          admin: adminAc,
          player: userAc,
        },
        defaultRole: "player",
        adminRoles: ["admin"],
      }),
    ],
    advanced: {
      // Derive from APP_ORIGIN so NODE_ENV=production still works over local HTTP.
      useSecureCookies: isSecureOrigin,
      // Host-only cookies prevent game iframe origins from receiving session cookies.
      crossSubDomainCookies: {
        enabled: false,
      },
      defaultCookieAttributes: {
        httpOnly: true,
        sameSite: "lax",
        path: "/",
      },
      database: {
        // Delegate ID generation to PostgreSQL DEFAULT uuidv7().
        generateId: false,
      },
    },
  });
}

export type AuthInstance = ReturnType<typeof createAuth>;
