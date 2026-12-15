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
  if (!rawRole) {
    return "player";
  }
  const roles = rawRole
    .split(",")
    .map((entry) => entry.trim().toLowerCase())
    .filter(Boolean);
  return roles.includes("admin") ? "admin" : "player";
}

function isUserBanned(user: {
  banned?: boolean | null | undefined;
  banExpires?: Date | string | null | undefined;
}): boolean {
  if (!user.banned) {
    return false;
  }
  if (!user.banExpires) {
    return true;
  }
  const expiresAt = user.banExpires instanceof Date ? user.banExpires : new Date(user.banExpires);
  return Number.isNaN(expiresAt.getTime()) || expiresAt.getTime() > Date.now();
}

export function createAuthGuards(auth?: AuthInstance) {
  const resolveAuthUser = async (request: FastifyRequest): Promise<AuthUser> => {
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
