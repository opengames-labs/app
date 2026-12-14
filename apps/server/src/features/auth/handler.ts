import { OpenGamesError } from "@opengames-labs/protocol";
import type { FastifyReply, FastifyRequest } from "fastify";
import type { AuthInstance } from "./auth-instance.ts";
import { toWebHeaders } from "./guards.ts";

function extractRequestBody(request: FastifyRequest): Uint8Array<ArrayBuffer> | string | undefined {
  if (request.method === "GET" || request.method === "HEAD") {
    return undefined;
  }
  if (request.body === undefined || request.body === null) {
    return undefined;
  }
  if (request.body instanceof Uint8Array) {
    return request.body.byteLength > 0 ? Uint8Array.from(request.body) : undefined;
  }
  if (typeof request.body === "string") {
    return request.body.length > 0 ? request.body : undefined;
  }
  return JSON.stringify(request.body);
}

export function createBetterAuthRouteHandler(auth: AuthInstance | undefined, appOrigin: string) {
  return async (request: FastifyRequest, reply: FastifyReply) => {
    if (!auth) {
      throw new OpenGamesError("SERVICE_UNAVAILABLE", "Authentication service is not configured.");
    }

    const url = new URL(request.url, appOrigin);
    const headers = toWebHeaders(request.headers);
    const body = extractRequestBody(request);

    const init: RequestInit = {
      method: request.method,
      headers,
    };
    headers.delete("content-length");
    if (body !== undefined) {
      init.body = body;
    }

    const response = await auth.handler(new Request(url.toString(), init));

    reply.status(response.status);
    for (const [key, value] of response.headers.entries()) {
      if (key.toLowerCase() === "set-cookie") {
        continue;
      }
      reply.header(key, value);
    }

    const setCookies = response.headers.getSetCookie();
    if (setCookies.length > 0) {
      reply.header("set-cookie", setCookies);
    }

    const payload = Buffer.from(await response.arrayBuffer());
    return reply.send(payload.length > 0 ? payload : undefined);
  };
}
