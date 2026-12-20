import { describe, expect, it, vi } from "vitest";
import { createPlayConsole } from "./play-console";

describe("createPlayConsole", () => {
  it("formats arguments into one message line", () => {
    const log = createPlayConsole();

    log.log("info", "loaded", { level: 3 }, 42);

    expect(log.getEntries()).toMatchObject([{ level: "info", message: 'loaded {"level":3} 42' }]);
  });

  it("notifies subscribers and stops after unsubscribing", () => {
    const log = createPlayConsole();
    const listener = vi.fn();
    const unsubscribe = log.subscribe(listener);

    log.log("debug", "one");
    log.clear();
    unsubscribe();
    log.log("debug", "two");

    expect(listener).toHaveBeenCalledTimes(2);
  });

  it("drops the oldest entries past the limit", () => {
    const log = createPlayConsole(2);

    log.log("info", "a");
    log.log("info", "b");
    log.log("info", "c");

    expect(log.getEntries().map((entry) => entry.message)).toEqual(["b", "c"]);
  });
});
