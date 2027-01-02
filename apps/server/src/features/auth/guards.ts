import { OpenGamesError } from "@opengames-labs/protocol";
import type { FastifyRequest, preHandlerHookHandler } from "fastify";
import type { AuthInstance } from "./auth-instance.ts";

export type UserRole = "player" | "admin";

export interface AuthUser {
  id: string;
  email: string;
  displayName: string;
  role: UserRole;
}

declare module "fastify" {
  interface FastifyRequest {
    authUser?: AuthUser | undefined;
  }
}

export function toWebHeaders(rawHeaders: FastifyRequest["headers"]): Headers {
  const headers = new Headers();
  for (const [key, value] of Object.entries(rawHeaders)) {
    if (value === undefined) {
      continue;
    }
    if (Array.isArray(value)) {
      for (const item of value) {
        headers.append(key, item);
      }
    } else {
      headers.append(key, value);
    }
  }
  return headers;
}

function normalizeUserRole(rawRole: string | null | undefined): UserRole {
  return rawRole?.split(",").some((r) => r.trim().toLowerCase() === "admin") ? "admin" : "player";
}

function isUserBanned(user: {
  banned?: boolean | null | undefined;
  banExpires?: Date | string | null | undefined;
}): boolean {
  if (!user.banned) return false;
  if (!user.banExpires) return true;
  const ts = new Date(user.banExpires).getTime();
  return Number.isNaN(ts) || ts > Date.now();
}

const SAFE_HTTP_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

function singleHeaderValue(value: string | string[] | undefined): string | null | undefined {
  return Array.isArray(value) ? (value.length === 1 ? value[0] : null) : value;
}

function assertSameOriginMutation(request: FastifyRequest, appOrigin: string): void {
  if (SAFE_HTTP_METHODS.has(request.method)) {
    return;
  }

  const origin = singleHeaderValue(request.headers.origin);
  const fetchSite = singleHeaderValue(request.headers["sec-fetch-site"]);

  if (
    (fetchSite !== undefined && fetchSite !== "same-origin") ||
    (origin !== undefined && origin !== appOrigin)
  ) {
    throw new OpenGamesError("FORBIDDEN", "Cross-origin state-changing requests are not allowed.");
  }
  if (request.headers.cookie && origin === undefined && !fetchSite) {
    const referer = singleHeaderValue(request.headers.referer);
    if (referer) {
      try {
        if (new URL(referer).origin === appOrigin) return;
      } catch {
        // Malformed Referer fails the origin check below.
      }
    }
    throw new OpenGamesError("FORBIDDEN", "Origin header is required for state-changing requests.");
  }
}

export function createAuthGuards(auth?: AuthInstance, appOrigin?: string) {
  const resolveAuthUser = async (request: FastifyRequest): Promise<AuthUser> => {
    if (appOrigin) {
      assertSameOriginMutation(request, appOrigin);
    }
    if (request.authUser) {
      return request.authUser;
    }
    if (!auth) {
      throw new OpenGamesError("SERVICE_UNAVAILABLE", "Authentication service is not configured.");
    }

    const sessionResult = await auth.api.getSession({
      headers: toWebHeaders(request.headers),
    });

    if (!sessionResult?.user) {
      throw new OpenGamesError("UNAUTHORIZED", "Authentication required.");
    }

    const sessionUser = sessionResult.user as {
      id: string;
      email: string;
      name: string;
      role?: string | null;
      banned?: boolean | null;
      banExpires?: Date | string | null;
    };

    if (isUserBanned(sessionUser)) {
      throw new OpenGamesError("FORBIDDEN", "Account is suspended.");
    }

    const authUser: AuthUser = {
      id: sessionUser.id,
      email: sessionUser.email,
      displayName: sessionUser.name,
      role: normalizeUserRole(sessionUser.role),
    };
    request.authUser = authUser;
    return authUser;
  };

  const requireAuth: preHandlerHookHandler = async (request) => {
    await resolveAuthUser(request);
  };

  const requireRole = (requiredRole: UserRole): preHandlerHookHandler => {
    return async (request) => {
      const authUser = await resolveAuthUser(request);
      if (requiredRole === "admin" && authUser.role !== "admin") {
        throw new OpenGamesError("INSUFFICIENT_ROLE", "Admin role is required.");
      }
    };
  };

  return {
    requireAuth,
    requireRole,
  };
}

export type AuthGuards = ReturnType<typeof createAuthGuards>;
