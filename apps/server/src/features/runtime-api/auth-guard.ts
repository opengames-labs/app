import { createHash, timingSafeEqual } from "node:crypto";
import { OpenGamesError } from "@opengames-labs/protocol";
import type { preHandlerHookHandler } from "fastify";

export interface RuntimeAuthOptions {
  primaryToken?: string | undefined;
  nextToken?: string | undefined;
}

function sha256Digest(value: string): Buffer {
  return createHash("sha256").update(value, "utf8").digest();
}

function extractBearerToken(authorizationHeader: string | string[] | undefined): string | null {
  if (typeof authorizationHeader !== "string") {
    return null;
  }
  const match = /^Bearer\s+(\S+)$/i.exec(authorizationHeader.trim());
  return match?.[1] ?? null;
}

function extractProcessId(processIdHeader: string | string[] | undefined): string | null {
  if (typeof processIdHeader !== "string") {
    return null;
  }
  const trimmed = processIdHeader.trim();
  if (trimmed.length === 0 || trimmed.length > 128 || /\s/.test(trimmed)) {
    return null;
  }
  return trimmed;
}

export function createRuntimeAuthGuard(options: RuntimeAuthOptions): preHandlerHookHandler {
  const allowedTokenDigests = [options.primaryToken, options.nextToken]
    .filter((token): token is string => typeof token === "string" && token.length > 0)
    .map(sha256Digest);

  return async (request) => {
    if (allowedTokenDigests.length === 0) {
      throw new OpenGamesError("RUNTIME_AUTH_INVALID", "Runtime API authentication is disabled.");
    }

    const processId = extractProcessId(request.headers["x-runtime-process-id"]);
    if (!processId) {
      throw new OpenGamesError("RUNTIME_AUTH_INVALID", "Missing or invalid X-Runtime-Process-Id.");
    }

    const token = extractBearerToken(request.headers.authorization);
    if (!token) {
      throw new OpenGamesError("RUNTIME_AUTH_INVALID", "Missing or invalid Runtime Bearer token.");
    }

    const presentedDigest = sha256Digest(token);
    let matched = false;
    for (const expectedDigest of allowedTokenDigests) {
      if (timingSafeEqual(presentedDigest, expectedDigest)) {
        matched = true;
      }
    }

    if (!matched) {
      throw new OpenGamesError("RUNTIME_AUTH_INVALID", "Invalid Runtime API credentials.");
    }

    request.log = request.log.child({ runtimeProcessId: processId });
  };
}
