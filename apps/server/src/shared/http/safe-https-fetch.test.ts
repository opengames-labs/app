import { Readable } from "node:stream";
import { describe, expect, it, vi } from "vitest";
import {
  assertSafeHttpsUrl,
  createPinnedLookup,
  type DnsLookupFn,
  type HttpRequestFn,
  isBlockedIpAddress,
  parseAllowedHost,
  resolveAndVerifyHost,
  type SafeHttpsGetOptions,
  safeHttpsGet,
} from "./safe-https-fetch.ts";

interface MockResponseSpec {
  statusCode?: number;
  headers?: Record<string, string | string[]>;
  chunks?: Array<string | Buffer>;
  delayMs?: number;
  error?: Error;
  body?: (signal: AbortSignal) => AsyncIterable<Buffer | Uint8Array | string>;
}

const PUBLIC_IPV4 = "93.184.216.34";
const PUBLIC_IPV6 = "2606:2800:220:1:248:1893:25c8:1946";
const CATALOG_URL = "https://catalog.example.com/catalog.json";

const publicDnsLookup: DnsLookupFn = async () => [{ address: PUBLIC_IPV4, family: 4 }];
const slowDnsLookup: DnsLookupFn = () =>
  new Promise((resolve) => setTimeout(() => resolve([{ address: PUBLIC_IPV4, family: 4 }]), 200));

const baseOptions = {
  timeoutMs: 5_000,
  maxBytes: 1024,
  maxRedirects: 3,
  dnsLookup: publicDnsLookup,
};

function fetchCatalog(url: string, extra: Partial<SafeHttpsGetOptions>) {
  return safeHttpsGet(url, { ...baseOptions, ...extra });
}

function createMockHttpRequest(responses: MockResponseSpec[]) {
  const calls: Array<{
    url: URL;
    method: "GET";
    headers: Record<string, string>;
    maxRedirections: number;
    destroySpy: ReturnType<typeof vi.spyOn>;
  }> = [];
  let index = 0;

  const httpRequest: HttpRequestFn = async (url, options) => {
    const spec = responses[index++];
    if (!spec) {
      throw new Error("Unexpected HTTP request");
    }

    const body = Readable.from(spec.body ? spec.body(options.signal) : (spec.chunks ?? []));
    calls.push({
      url,
      method: options.method,
      headers: options.headers,
      maxRedirections: options.maxRedirections,
      destroySpy: vi.spyOn(body, "destroy"),
    });

    if (spec.delayMs) {
      await new Promise<void>((resolve, reject) => {
        const timer = setTimeout(resolve, spec.delayMs);
        options.signal.addEventListener(
          "abort",
          () => {
            clearTimeout(timer);
            reject(options.signal.reason ?? new Error("Aborted"));
          },
          { once: true },
        );
      });
    }

    if (spec.error) {
      throw spec.error;
    }

    return {
      statusCode: spec.statusCode ?? 200,
      headers: spec.headers ?? {},
      body,
    };
  };

  return { httpRequest, calls };
}

describe("isBlockedIpAddress", () => {
  it("allows globally routable IPv4 and IPv6 addresses", () => {
    const allowed = [
      "1.1.1.1",
      "8.8.8.8",
      PUBLIC_IPV4,
      "172.32.0.1",
      PUBLIC_IPV6,
      `::ffff:${PUBLIC_IPV4}`,
    ];

    for (const ip of allowed) {
      expect(isBlockedIpAddress(ip), `expected ${ip} to be allowed`).toBe(false);
    }
  });

  it("blocks private, loopback, link-local, metadata, CGNAT, non-global IPv6, zone IDs, and IPv4-compatible IPv6", () => {
    const blocked = [
      "",
      "not-an-ip",
      "0.0.0.0",
      "10.0.0.1",
      "100.64.0.1",
      "127.0.0.1",
      "169.254.169.254",
      "172.16.0.1",
      "192.168.1.1",
      "224.0.0.1",
      "::",
      "::1",
      "::7f00:1",
      "::8.8.8.8",
      "[::8.8.8.8]",
      "::127.0.0.1",
      "::ffff:127.0.0.1",
      "::ffff:169.254.169.254",
      "64:ff9b::10.0.0.1",
      "fc00::1",
      "fe00::1",
      "fe80::1",
      "fe80::1%eth0",
      `${PUBLIC_IPV6}%en0`,
      "ff02::1",
      "2001:db8::1",
      "2002:7f00:0001::1",
    ];

    for (const ip of blocked) {
      expect(isBlockedIpAddress(ip), `expected ${ip} to be blocked`).toBe(true);
    }
  });
});

describe("parseAllowedHost", () => {
  const maxLengthHost = `${"a".repeat(63)}.${"b".repeat(63)}.${"c".repeat(63)}.${"d".repeat(61)}`;

  it("normalizes valid hostnames, IDNs, and IPv6 literals", () => {
    const validCases = [
      ["  Catalog.Example.COM. ", "catalog.example.com"],
      ["bücher.example", "xn--bcher-kva.example"],
      [PUBLIC_IPV6, PUBLIC_IPV6],
      [`[${PUBLIC_IPV6}]`, PUBLIC_IPV6],
      ["[2001:0db8::1]", "2001:db8::1"],
      [maxLengthHost, maxLengthHost],
    ] as const;

    for (const [input, expected] of validCases) {
      expect(parseAllowedHost(input), input).toBe(expected);
    }
  });

  it("rejects ports, slashes, paths, schemes, malformed brackets, empty labels, wildcards, and >253 char hosts", () => {
    const invalid = [
      "",
      "   ",
      "catalog.example.com:8443",
      "catalog.example.com:443",
      `[${PUBLIC_IPV6}]:443`,
      "catalog.example.com/",
      "catalog.example.com/catalog.json",
      "https://catalog.example.com",
      `[${PUBLIC_IPV6}`,
      `${PUBLIC_IPV6}]`,
      ".example.com",
      "catalog..example.com",
      "catalog.example.com..",
      "*.example.com",
      `${maxLengthHost}e`,
    ];

    for (const entry of invalid) {
      expect(parseAllowedHost(entry), `expected "${entry}" to be rejected`).toBeNull();
    }
  });
});

describe("assertSafeHttpsUrl", () => {
  it.each([
    [
      "VALIDATION_ERROR",
      400,
      [
        "http://catalog.example.com/catalog.json",
        "not-a-url",
        "https://user:pass@catalog.example.com/catalog.json",
        "https://catalog.example.com../catalog.json",
        "https://catalog..example.com/catalog.json",
        "https://localhost../catalog.json",
      ],
    ],
    [
      "FORBIDDEN",
      403,
      [
        "https://localhost/catalog.json",
        "https://api.localhost/catalog.json",
        "https://service.local/catalog.json",
        "https://service.internal/catalog.json",
        "https://router.home.arpa/catalog.json",
        "https://metadata.google.internal/computeMetadata/v1/",
        "https://metadata/computeMetadata",
        "https://redis/x",
        "https://127.0.0.1/catalog.json",
        "https://169.254.169.254/latest/meta-data/",
        "https://[::1]/catalog.json",
        "https://[::8.8.8.8]/catalog.json",
      ],
    ],
  ] as const)("rejects unsafe URLs with %s", (code, statusCode, urls) => {
    for (const url of urls) {
      expect(() => assertSafeHttpsUrl(url), url).toThrowError(
        expect.objectContaining({ code, statusCode }),
      );
    }
  });

  it("normalizes trailing dots and enforces allowedHosts", () => {
    const normalized = assertSafeHttpsUrl("https://catalog.example.com./catalog.json", {
      allowedHosts: ["catalog.example.com"],
    });

    expect(normalized.hostname).toBe("catalog.example.com");
    expect(normalized.toString()).toBe(CATALOG_URL);

    expect(() =>
      assertSafeHttpsUrl("https://other.example.com/catalog.json", {
        allowedHosts: ["catalog.example.com"],
      }),
    ).toThrowError(expect.objectContaining({ code: "FORBIDDEN", statusCode: 403 }));
  });
});

describe("resolveAndVerifyHost", () => {
  it("handles literal IPs without DNS and verifies DNS records with derived IP family", async () => {
    const unusedDns = vi.fn<DnsLookupFn>();

    await expect(
      resolveAndVerifyHost(new URL(`https://${PUBLIC_IPV4}/catalog.json`), unusedDns),
    ).resolves.toEqual([{ address: PUBLIC_IPV4, family: 4 }]);
    await expect(
      resolveAndVerifyHost(new URL(`https://[${PUBLIC_IPV6}]/catalog.json`), unusedDns),
    ).resolves.toEqual([{ address: PUBLIC_IPV6, family: 6 }]);
    await expect(
      resolveAndVerifyHost(new URL("https://127.0.0.1/catalog.json"), unusedDns),
    ).rejects.toMatchObject({ code: "FORBIDDEN", statusCode: 403 });
    expect(unusedDns).not.toHaveBeenCalled();

    const mislabeledDns: DnsLookupFn = async () => [
      { address: PUBLIC_IPV6, family: 4 },
      { address: PUBLIC_IPV4, family: 6 },
    ];
    await expect(resolveAndVerifyHost(new URL(CATALOG_URL), mislabeledDns)).resolves.toEqual([
      { address: PUBLIC_IPV6, family: 6 },
      { address: PUBLIC_IPV4, family: 4 },
    ]);

    const mixedDns: DnsLookupFn = async () => [
      { address: PUBLIC_IPV4, family: 4 },
      { address: "127.0.0.1", family: 4 },
    ];
    await expect(resolveAndVerifyHost(new URL(CATALOG_URL), mixedDns)).rejects.toMatchObject({
      code: "FORBIDDEN",
      statusCode: 403,
    });
  });

  it("handles empty results, DNS errors, and timeouts", async () => {
    await expect(resolveAndVerifyHost(new URL(CATALOG_URL), async () => [])).rejects.toMatchObject({
      code: "SERVICE_UNAVAILABLE",
      statusCode: 503,
    });

    const dnsCause = new Error("ENOTFOUND");
    await expect(
      resolveAndVerifyHost(new URL(CATALOG_URL), async () => {
        throw dnsCause;
      }),
    ).rejects.toMatchObject({
      code: "SERVICE_UNAVAILABLE",
      statusCode: 503,
      cause: dnsCause,
    });

    for (const timeout of [20, 0, Number.NaN]) {
      await expect(
        resolveAndVerifyHost(new URL(CATALOG_URL), slowDnsLookup, timeout),
      ).rejects.toMatchObject({ code: "REQUEST_TIMEOUT", statusCode: 408 });
    }
  });
});

describe("createPinnedLookup", () => {
  it("filters pinned addresses by IP family and returns ENOTFOUND when unavailable", () => {
    const dualStack = createPinnedLookup([
      { address: PUBLIC_IPV6, family: 6 },
      { address: PUBLIC_IPV4, family: 4 },
    ]);

    const cases = [
      [{ family: 4 }, [null, PUBLIC_IPV4, 4]],
      [4, [null, PUBLIC_IPV4, 4]],
      [{ family: 4, all: true }, [null, [{ address: PUBLIC_IPV4, family: 4 }]]],
      [
        { all: true },
        [
          null,
          [
            { address: PUBLIC_IPV6, family: 6 },
            { address: PUBLIC_IPV4, family: 4 },
          ],
        ],
      ],
    ] as const;

    for (const [lookupOptions, expectedArgs] of cases) {
      const cb = vi.fn();
      dualStack("catalog.example.com", lookupOptions, cb);
      expect(cb).toHaveBeenCalledWith(...expectedArgs);
    }

    const missingCb = vi.fn();
    createPinnedLookup([{ address: PUBLIC_IPV4, family: 4 }])(
      "catalog.example.com",
      { family: 6 },
      missingCb,
    );
    expect(missingCb).toHaveBeenCalledWith(expect.objectContaining({ code: "ENOTFOUND" }), "");
  });
});

describe("safeHttpsGet", () => {
  it("handles 200 OK with identity encoding and 304 Not Modified", async () => {
    const okMock = createMockHttpRequest([
      {
        headers: { etag: '"v2"', "content-encoding": "identity" },
        chunks: ['{"catalogVersion":1}'],
      },
    ]);

    const okResult = await fetchCatalog(CATALOG_URL, {
      etag: '"v1"',
      httpRequest: okMock.httpRequest,
    });

    expect(okResult).toEqual({
      status: 200,
      etag: '"v2"',
      body: Buffer.from('{"catalogVersion":1}'),
      finalUrl: CATALOG_URL,
      sameOrigin: true,
    });
    expect(okMock.calls[0]).toMatchObject({
      method: "GET",
      maxRedirections: 0,
      headers: expect.objectContaining({
        "accept-encoding": "identity",
        "if-none-match": '"v1"',
      }),
    });

    const notModifiedMock = createMockHttpRequest([{ statusCode: 304 }]);
    const notModifiedResult = await fetchCatalog(CATALOG_URL, {
      etag: '"v1"',
      httpRequest: notModifiedMock.httpRequest,
    });

    expect(notModifiedResult).toEqual({
      status: 304,
      etag: '"v1"',
      finalUrl: CATALOG_URL,
      sameOrigin: true,
    });
    expect(notModifiedMock.calls[0]?.destroySpy).toHaveBeenCalled();
  });

  it("keeps sameOrigin sticky across redirect chains and rejects unsolicited cross-origin 304", async () => {
    const sameOriginMock = createMockHttpRequest([
      { statusCode: 302, headers: { location: "/v2/catalog.json" } },
      { chunks: ['{"ok":true}'] },
    ]);

    await expect(
      fetchCatalog("https://catalog.example.com/v1/catalog.json", {
        etag: '"v1"',
        httpRequest: sameOriginMock.httpRequest,
      }),
    ).resolves.toMatchObject({
      status: 200,
      finalUrl: "https://catalog.example.com/v2/catalog.json",
      sameOrigin: true,
    });
    expect(sameOriginMock.calls[1]?.headers["if-none-match"]).toBe('"v1"');

    // A -> B -> A must keep sameOrigin false and never re-attach If-None-Match.
    const bounceMock = createMockHttpRequest([
      { statusCode: 302, headers: { location: "https://cdn.example.com./hop" } },
      { statusCode: 302, headers: { location: CATALOG_URL } },
      { headers: { etag: '"v2"' }, chunks: ['{"ok":true}'] },
    ]);

    await expect(
      fetchCatalog(CATALOG_URL, { etag: '"v1"', httpRequest: bounceMock.httpRequest }),
    ).resolves.toEqual({
      status: 200,
      etag: '"v2"',
      body: Buffer.from('{"ok":true}'),
      finalUrl: CATALOG_URL,
      sameOrigin: false,
    });
    expect(bounceMock.calls[1]?.headers["if-none-match"]).toBeUndefined();
    expect(bounceMock.calls[2]?.headers["if-none-match"]).toBeUndefined();

    const crossOrigin304Mock = createMockHttpRequest([
      { statusCode: 302, headers: { location: "https://cdn.example.com/catalog.json" } },
      { statusCode: 304 },
    ]);

    await expect(
      fetchCatalog(CATALOG_URL, { etag: '"v1"', httpRequest: crossOrigin304Mock.httpRequest }),
    ).rejects.toMatchObject({ code: "SERVICE_UNAVAILABLE", statusCode: 503 });
  });

  it.each<[string, MockResponseSpec[], Partial<SafeHttpsGetOptions>, string, number]>([
    [
      "HTTP downgrade",
      [{ statusCode: 302, headers: { location: "http://cdn.example.com/catalog.json" } }],
      {},
      "FORBIDDEN",
      403,
    ],
    [
      "SSRF literal IP target",
      [{ statusCode: 302, headers: { location: "https://169.254.169.254/latest" } }],
      {},
      "FORBIDDEN",
      403,
    ],
    ["missing Location header", [{ statusCode: 302 }], {}, "SERVICE_UNAVAILABLE", 503],
    [
      "invalid Location header",
      [{ statusCode: 302, headers: { location: "http://[::1" } }],
      {},
      "SERVICE_UNAVAILABLE",
      503,
    ],
    [
      "maxRedirects exceeded",
      [
        { statusCode: 302, headers: { location: "https://catalog.example.com/step-2" } },
        { statusCode: 302, headers: { location: "https://catalog.example.com/step-3" } },
      ],
      { maxRedirects: 1 },
      "FORBIDDEN",
      403,
    ],
    [
      "disallowed host",
      [{ statusCode: 302, headers: { location: "https://cdn.example.com/catalog.json" } }],
      { allowedHosts: ["catalog.example.com"] },
      "FORBIDDEN",
      403,
    ],
    [
      "redirect-hop DNS SSRF",
      [{ statusCode: 302, headers: { location: "https://hop2.example.com/catalog.json" } }],
      {
        dnsLookup: async (hostname) => [
          { address: hostname === "hop2.example.com" ? "127.0.0.1" : PUBLIC_IPV4, family: 4 },
        ],
      },
      "FORBIDDEN",
      403,
    ],
  ])("blocks unsafe redirect (%s)", async (_label, responses, extra, code, statusCode) => {
    const mock = createMockHttpRequest(responses);
    await expect(
      fetchCatalog(CATALOG_URL, { ...extra, httpRequest: mock.httpRequest }),
    ).rejects.toMatchObject({ code, statusCode });
    expect(mock.calls).toHaveLength(responses.length);
  });

  it.each<[string, MockResponseSpec, string, number, boolean]>([
    [
      "non-identity content-encoding",
      { headers: { "content-encoding": "gzip" }, chunks: ["compressed"] },
      "SERVICE_UNAVAILABLE",
      503,
      true,
    ],
    [
      "Content-Length over maxBytes",
      { headers: { "content-length": "2048" }, chunks: ["small"] },
      "PAYLOAD_TOO_LARGE",
      413,
      true,
    ],
    [
      "streamed body over maxBytes",
      { chunks: ["a".repeat(600), "b".repeat(600)] },
      "PAYLOAD_TOO_LARGE",
      413,
      true,
    ],
    ["HTTP 502 status", { statusCode: 502 }, "SERVICE_UNAVAILABLE", 503, true],
    ["transport error", { error: new Error("ECONNREFUSED") }, "SERVICE_UNAVAILABLE", 503, false],
  ])("rejects invalid response (%s)", async (_label, spec, code, statusCode, shouldDestroy) => {
    const mock = createMockHttpRequest([spec]);
    await expect(
      fetchCatalog(CATALOG_URL, { httpRequest: mock.httpRequest }),
    ).rejects.toMatchObject({ code, statusCode });

    if (shouldDestroy) {
      expect(mock.calls[0]?.destroySpy).toHaveBeenCalled();
    }
  });

  it("returns REQUEST_TIMEOUT for invalid timeoutMs and during DNS, request, or body read", async () => {
    for (const timeoutMs of [Number.NaN, Number.POSITIVE_INFINITY, 0]) {
      await expect(
        fetchCatalog(CATALOG_URL, {
          timeoutMs,
          httpRequest: createMockHttpRequest([]).httpRequest,
        }),
      ).rejects.toMatchObject({ code: "REQUEST_TIMEOUT", statusCode: 408 });
    }

    await expect(
      fetchCatalog(CATALOG_URL, {
        timeoutMs: 20,
        dnsLookup: slowDnsLookup,
        httpRequest: createMockHttpRequest([]).httpRequest,
      }),
    ).rejects.toMatchObject({ code: "REQUEST_TIMEOUT", statusCode: 408 });

    const slowRequest = createMockHttpRequest([{ delayMs: 200, chunks: ["{}"] }]);
    await expect(
      fetchCatalog(CATALOG_URL, { timeoutMs: 20, httpRequest: slowRequest.httpRequest }),
    ).rejects.toMatchObject({ code: "REQUEST_TIMEOUT", statusCode: 408 });

    const slowBody = createMockHttpRequest([
      {
        body: (signal) =>
          (async function* () {
            yield Buffer.from("partial");
            await new Promise<never>((_resolve, reject) => {
              signal.addEventListener(
                "abort",
                () => reject(signal.reason ?? new Error("Aborted")),
                { once: true },
              );
            });
          })(),
      },
    ]);
    await expect(
      fetchCatalog(CATALOG_URL, { timeoutMs: 20, httpRequest: slowBody.httpRequest }),
    ).rejects.toMatchObject({ code: "REQUEST_TIMEOUT", statusCode: 408 });
    expect(slowBody.calls[0]?.destroySpy).toHaveBeenCalled();
  });
});
