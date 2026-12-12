import { describe, expect, it } from "vitest";
import { blobAvatar, blobAvatarDataUri, seedHash } from "./blob-avatar.ts";

// FIPS 180-2 / NIST example vectors.
const SHA_256_VECTORS: [string, string][] = [
  ["", "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855"],
  ["abc", "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad"],
  [
    "abcdbcdecdefdefgefghfghighijhijkijkljklmklmnlmnomnopnopq",
    "248d6a61d20638b8e5c026930c3e6039a33ce45964ff2167f6ecedd419db06c1",
  ],
];

describe("seedHash", () => {
  it.each(SHA_256_VECTORS)("hashes %j with SHA-256", (input, expected) => {
    expect(seedHash(input)).toBe(expected);
  });

  it("hashes non-ASCII input as UTF-8", () => {
    expect(seedHash("ü")).toHaveLength(64);
    expect(seedHash("ü")).not.toBe(seedHash("u"));
  });
});

describe("blobAvatar", () => {
  it("is deterministic and ignores email case and surrounding whitespace", () => {
    expect(blobAvatar(" Player@Example.com ")).toBe(blobAvatar("player@example.com"));
  });

  it("differs between emails", () => {
    expect(blobAvatar("a@example.com")).not.toBe(blobAvatar("b@example.com"));
  });

  it("crops the icon variant and draws a squircle background for the squircle variant", () => {
    const icon = blobAvatar("player@example.com");
    const squircle = blobAvatar("player@example.com", { variant: "squircle", size: 96 });

    expect(icon).toContain('viewBox="8 9 84 84"');
    expect(icon).not.toContain("<rect");
    expect(squircle).toContain('viewBox="0 0 100 100" width="96" height="96"');
    expect(squircle).toContain('<rect width="100" height="100" rx="24"');
  });

  it("produces a data URI usable as an image source", () => {
    expect(blobAvatarDataUri("player@example.com")).toMatch(/^data:image\/svg\+xml;utf8,%3Csvg/);
  });
});
