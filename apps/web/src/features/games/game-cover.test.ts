import { describe, expect, it } from "vitest";
import { gameCover, gameCoverDataUri } from "./game-cover";

describe("gameCover", () => {
  it("draws the same cover for the same source, ignoring case and whitespace", () => {
    expect(gameCover("github.com/owner/space-duel")).toBe(
      gameCover("  GitHub.com/Owner/Space-Duel "),
    );
  });

  it("draws different covers for different sources", () => {
    expect(gameCover("github.com/owner/space-duel")).not.toBe(
      gameCover("github.com/owner/tile-tumble"),
    );
  });

  it("returns a 16:10 SVG usable as an image source", () => {
    expect(gameCover("github.com/owner/space-duel")).toMatch(/^<svg [^>]*viewBox="0 0 160 100"/);
    expect(gameCoverDataUri("github.com/owner/space-duel")).toMatch(/^data:image\/svg\+xml;utf8,/);
  });
});
