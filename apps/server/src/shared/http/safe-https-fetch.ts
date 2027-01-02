import type { LookupAddress, LookupOptions } from "node:dns";
import { lookup as defaultDnsLookup } from "node:dns/promises";
import { isIP, type LookupFunction } from "node:net";
import { httpsUrlSchema, OpenGamesError } from "@opengames-labs/protocol";
import ipaddr from "ipaddr.js";
import { Agent, type Dispatcher, request as defaultUndiciRequest } from "undici";

export type DnsLookupFn = (
  hostname: string,
  options: { all: true; verbatim: true },
) => Promise<LookupAddress[]>;

export type HttpRequestFn = (
  url: URL,
  options: {
    method: "GET";
    headers: Record<string, string>;
    dispatcher: Dispatcher;
    signal: AbortSignal;
    maxRedirections: 0;
  },
) => Promise<{
  statusCode: number;
  headers: Record<string, string | string[] | undefined>;
  body: AsyncIterable<Buffer | Uint8Array | string> & { destroy(): void };
}>;

export interface SafeHttpsGetOptions {
  allowedHosts?: readonly string[];
  etag?: string;
  timeoutMs: number;
  maxBytes: number;
  maxRedirects: number;
  dnsLookup?: DnsLookupFn;
  httpRequest?: HttpRequestFn;
}

export type SafeHttpsGetResult =
  | { status: 304; etag?: string; finalUrl: string; sameOrigin: boolean }
  | { status: 200; body: Buffer; etag?: string; finalUrl: string; sameOrigin: boolean };

const REDIRECT_STATUS_CODES = new Set([301, 302, 303, 307, 308]);

const BLOCKED_HOST_RE =
  /(?:^|\.)(?:localhost|local|internal|home\.arpa)$|^localhost\.localdomain$|^metadata\.goog$/;

const DNS_HOSTNAME_RE =
  /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)*$/;

const GLOBAL_UNICAST_IPV6 = ipaddr.IPv6.parseCIDR("2000::/3");

// ipaddr.process() converts deprecated ::a.b.c.d IPv4-compatible IPv6 into IPv4.
const IPV4_COMPATIBLE_IPV6_RE = /^::(?=\d+\.\d+\.\d+\.\d+$)/;

function firstHeader(header: string | string[] | undefined): string | undefined {
  const value = Array.isArray(header) ? header[0] : header;
  return value?.trim() || undefined;
}

export function isBlockedIpAddress(rawIp: string): boolean {
  const normalized = rawIp.trim().replace(/^\[|\]$/g, "");
  if (!normalized || normalized.includes("%") || IPV4_COMPATIBLE_IPV6_RE.test(normalized)) {
    return true;
  }

  try {
    const address = ipaddr.process(normalized);
    return (
      address.range() !== "unicast" ||
      (address.kind() === "ipv6" && !address.match(GLOBAL_UNICAST_IPV6))
    );
  } catch {
    return true;
  }
}

export function parseAllowedHost(rawEntry: string): string | null {
  const trimmed = rawEntry.trim();
  if (!trimmed || trimmed.includes("/")) {
    return null;
  }

  if (trimmed.includes(":") && isIP(trimmed.replace(/^\[|\]$/g, "")) !== 6) {
    return null;
  }

  const url = URL.parse(`https://${isIP(trimmed) === 6 ? `[${trimmed}]` : trimmed}`);
  if (!url || url.href !== `https://${url.hostname}/`) {
    return null;
  }

  const host = url.hostname.replace(/^\[|\]$/g, "").replace(/\.$/, "");
  if (!host || host.length > 253 || (isIP(host) === 0 && !DNS_HOSTNAME_RE.test(host))) {
    return null;
  }

  return host;
}

export function assertSafeHttpsUrl(
  rawUrl: string,
  options: { allowedHosts?: readonly string[] } = {},
): URL {
  const schemaCheck = httpsUrlSchema.safeParse(rawUrl);
  if (!schemaCheck.success) {
    throw new OpenGamesError(
      "VALIDATION_ERROR",
      schemaCheck.error.issues[0]?.message ?? "URL must be a valid HTTPS URL.",
    );
  }

  const parsed = new URL(schemaCheck.data);
  const rawHost = parsed.hostname.replace(/^\[|\]$/g, "");

  if (rawHost.startsWith(".") || rawHost.includes("..")) {
    throw new OpenGamesError("VALIDATION_ERROR", "URL hostname contains invalid empty labels.");
  }

  const host = rawHost.replace(/\.$/, "");
  const ipVersion = isIP(host);

  if (
    !host ||
    BLOCKED_HOST_RE.test(host) ||
    (ipVersion === 0 ? !host.includes(".") : isBlockedIpAddress(host))
  ) {
    throw new OpenGamesError("FORBIDDEN", "Target catalog host is not allowed.");
  }

  if (options.allowedHosts?.length && !options.allowedHosts.includes(host)) {
    throw new OpenGamesError("FORBIDDEN", "Target catalog host is not in the allowed host list.");
  }

  if (rawHost !== host) {
    parsed.hostname = host;
  }

  return parsed;
}

export async function resolveAndVerifyHost(
  url: URL,
  dnsLookup: DnsLookupFn = defaultDnsLookup,
  timeoutOrSignal?: number | AbortSignal,
): Promise<Array<{ address: string; family: 4 | 6 }>> {
  const host = url.hostname.replace(/^\[|\]$/g, "").replace(/\.+$/, "");
  const literalVersion = isIP(host);
  if (literalVersion === 4 || literalVersion === 6) {
    if (isBlockedIpAddress(host)) {
      throw new OpenGamesError("FORBIDDEN", "Target catalog IP address is not allowed.");
    }
    return [{ address: host, family: literalVersion }];
  }

  let signal: AbortSignal | undefined;
  if (typeof timeoutOrSignal === "number") {
    if (!(timeoutOrSignal > 0) || !Number.isFinite(timeoutOrSignal)) {
      throw new OpenGamesError("REQUEST_TIMEOUT", "Catalog host DNS resolution timed out.");
    }
    signal = AbortSignal.timeout(timeoutOrSignal);
  } else {
    signal = timeoutOrSignal;
  }

  if (signal?.aborted) {
    throw new OpenGamesError("REQUEST_TIMEOUT", "Catalog host DNS resolution timed out.");
  }

  let records: LookupAddress[] = [];
  let dnsError: unknown;
  let onAbort: (() => void) | undefined;

  try {
    const lookupPromise = dnsLookup(host, { all: true, verbatim: true });
    if (signal) {
      lookupPromise.catch(() => {});
      records = await Promise.race([
        lookupPromise,
        new Promise<never>((_resolve, reject) => {
          onAbort = () => {
            reject(new OpenGamesError("REQUEST_TIMEOUT", "Catalog host DNS resolution timed out."));
          };
          signal.addEventListener("abort", onAbort, { once: true });
        }),
      ]);
    } else {
      records = await lookupPromise;
    }
  } catch (error) {
    if (error instanceof OpenGamesError) {
      throw error;
    }
    dnsError = error;
  } finally {
    if (signal && onAbort) {
      signal.removeEventListener("abort", onAbort);
    }
  }

  if (records.length === 0) {
    throw new OpenGamesError(
      "SERVICE_UNAVAILABLE",
      "Unable to resolve catalog host.",
      dnsError !== undefined ? { cause: dnsError } : undefined,
    );
  }

  return records.map(({ address }) => {
    if (isBlockedIpAddress(address)) {
      throw new OpenGamesError(
        "FORBIDDEN",
        "Target catalog host resolved to a restricted network address.",
      );
    }
    return { address, family: isIP(address) === 6 ? 6 : 4 };
  });
}

export function createPinnedLookup(
  resolvedAddresses: ReadonlyArray<{ address: string; family: 4 | 6 }>,
): (
  hostname: string,
  lookupOptions: LookupOptions | number | undefined,
  cb: Parameters<LookupFunction>[2],
) => void {
  return (_hostname, lookupOptions, cb) => {
    const rawFamily = typeof lookupOptions === "number" ? lookupOptions : lookupOptions?.family;
    const requestedFamily =
      rawFamily === 4 || rawFamily === "IPv4"
        ? 4
        : rawFamily === 6 || rawFamily === "IPv6"
          ? 6
          : undefined;
    const matches = requestedFamily
      ? resolvedAddresses.filter((entry) => entry.family === requestedFamily)
      : resolvedAddresses;

    const first = matches[0];
    if (!first) {
      cb(
        Object.assign(new Error("No verified address for requested IP family"), {
          code: "ENOTFOUND",
        }),
        "",
      );
      return;
    }

    if (typeof lookupOptions === "object" && lookupOptions?.all) {
      cb(
        null,
        matches.map(({ address, family }) => ({ address, family })),
      );
      return;
    }

    cb(null, first.address, first.family);
  };
}

async function readBodyWithinLimit(
  body: Awaited<ReturnType<HttpRequestFn>>["body"],
  maxBytes: number,
  signal: AbortSignal,
): Promise<Buffer> {
  const chunks: Buffer[] = [];
  let totalBytes = 0;

  try {
    for await (const chunk of body) {
      const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
      totalBytes += buffer.byteLength;
      if (totalBytes > maxBytes) {
        body.destroy();
        throw new OpenGamesError(
          "PAYLOAD_TOO_LARGE",
          `Catalog response exceeds maximum allowed size of ${maxBytes} bytes.`,
          { details: { maxBytes } },
        );
      }
      chunks.push(buffer);
    }
    return Buffer.concat(chunks);
  } catch (error) {
    if (error instanceof OpenGamesError) {
      throw error;
    }
    body.destroy();
    if (signal.aborted) {
      throw new OpenGamesError("REQUEST_TIMEOUT", "Catalog fetch timed out.");
    }
    throw new OpenGamesError("SERVICE_UNAVAILABLE", "Failed while reading catalog response.", {
      cause: error,
    });
  }
}

export async function safeHttpsGet(
  rawUrl: string,
  options: SafeHttpsGetOptions,
): Promise<SafeHttpsGetResult> {
  if (!(options.timeoutMs > 0) || !Number.isFinite(options.timeoutMs)) {
    throw new OpenGamesError("REQUEST_TIMEOUT", "Catalog fetch timed out.");
  }

  const dnsLookup = options.dnsLookup ?? defaultDnsLookup;
  const httpRequest = options.httpRequest ?? defaultUndiciRequest;
  const signal = AbortSignal.timeout(options.timeoutMs);

  let initialOrigin: string | undefined;
  let sameOrigin = true;
  let currentUrl = rawUrl;
  let redirects = 0;

  while (true) {
    let parsedUrl: URL;
    try {
      parsedUrl = assertSafeHttpsUrl(currentUrl, { allowedHosts: options.allowedHosts });
    } catch (error) {
      if (redirects > 0 && error instanceof OpenGamesError && error.code === "VALIDATION_ERROR") {
        throw new OpenGamesError("FORBIDDEN", `Unsafe catalog redirect target: ${error.message}`);
      }
      throw error;
    }

    initialOrigin ??= parsedUrl.origin;
    sameOrigin &&= parsedUrl.origin === initialOrigin;

    const resolvedAddresses = await resolveAndVerifyHost(parsedUrl, dnsLookup, signal);
    const headers: Record<string, string> = {
      accept: "application/json",
      "accept-encoding": "identity",
      "user-agent": "OpenGames-App/0.1",
      ...(options.etag && sameOrigin ? { "if-none-match": options.etag } : {}),
    };

    // Pin validated IPs and disable Undici timers so AbortSignal is the sole deadline.
    const agent = new Agent({
      allowH2: false,
      headersTimeout: 0,
      bodyTimeout: 0,
      connectTimeout: 0,
      connect: { rejectUnauthorized: true, lookup: createPinnedLookup(resolvedAddresses) },
    });

    try {
      const response = await httpRequest(parsedUrl, {
        method: "GET",
        headers,
        dispatcher: agent,
        signal,
        maxRedirections: 0,
      }).catch((error) => {
        if (error instanceof OpenGamesError) {
          throw error;
        }
        if (signal.aborted) {
          throw new OpenGamesError("REQUEST_TIMEOUT", "Catalog fetch timed out.");
        }
        throw new OpenGamesError(
          "SERVICE_UNAVAILABLE",
          "Failed to fetch catalog from remote host.",
          { cause: error },
        );
      });

      const { statusCode } = response;
      const responseEtag = firstHeader(response.headers.etag);

      if (REDIRECT_STATUS_CODES.has(statusCode)) {
        response.body.destroy();
        const location = firstHeader(response.headers.location);
        if (!location) {
          throw new OpenGamesError(
            "SERVICE_UNAVAILABLE",
            "Catalog redirect response is missing a Location header.",
          );
        }
        if (redirects >= options.maxRedirects) {
          throw new OpenGamesError(
            "FORBIDDEN",
            `Catalog fetch exceeded maximum of ${options.maxRedirects} redirects.`,
            { details: { maxRedirects: options.maxRedirects } },
          );
        }

        const nextUrl = URL.parse(location, parsedUrl);
        if (!nextUrl) {
          throw new OpenGamesError(
            "SERVICE_UNAVAILABLE",
            "Catalog redirect target is not a valid URL.",
          );
        }

        redirects += 1;
        currentUrl = nextUrl.toString();
        continue;
      }

      if (statusCode === 304) {
        response.body.destroy();
        if (!headers["if-none-match"]) {
          throw new OpenGamesError(
            "SERVICE_UNAVAILABLE",
            "Catalog server unexpectedly responded with HTTP 304 Not Modified.",
          );
        }
        return {
          status: 304,
          etag: responseEtag ?? options.etag,
          finalUrl: parsedUrl.toString(),
          sameOrigin,
        };
      }

      if (statusCode !== 200) {
        response.body.destroy();
        throw new OpenGamesError(
          "SERVICE_UNAVAILABLE",
          `Catalog server responded with HTTP ${statusCode}.`,
          { details: { statusCode } },
        );
      }

      const contentEncoding = [response.headers["content-encoding"]]
        .flat()
        .join(",")
        .trim()
        .toLowerCase();
      if (contentEncoding && contentEncoding !== "identity") {
        response.body.destroy();
        throw new OpenGamesError(
          "SERVICE_UNAVAILABLE",
          "Catalog server returned an unsupported content encoding.",
        );
      }

      const contentLength = Number(firstHeader(response.headers["content-length"]));
      if (Number.isFinite(contentLength) && contentLength > options.maxBytes) {
        response.body.destroy();
        throw new OpenGamesError(
          "PAYLOAD_TOO_LARGE",
          `Catalog response exceeds maximum allowed size of ${options.maxBytes} bytes.`,
          { details: { maxBytes: options.maxBytes, contentLength } },
        );
      }

      const body = await readBodyWithinLimit(response.body, options.maxBytes, signal);
      return {
        status: 200,
        body,
        etag: responseEtag,
        finalUrl: parsedUrl.toString(),
        sameOrigin,
      };
    } finally {
      await agent.destroy();
    }
  }
}
