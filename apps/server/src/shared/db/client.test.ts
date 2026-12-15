import type { PoolClient } from "pg";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createDatabase, type DatabaseConnection } from "./client.ts";

describe("createDatabase checkHealth", () => {
  const databases: DatabaseConnection[] = [];

  afterEach(async () => {
    vi.useRealTimers();
    while (databases.length > 0) {
      const database = databases.pop();
      if (database) {
        await database.close();
      }
    }
  });

  function createTestDatabase() {
    const database = createDatabase("postgresql://opengames:opengames@127.0.0.1:5432/opengames");
    databases.push(database);
    return database;
  }

  it("returns true and returns the client to the pool when SELECT 1 succeeds", async () => {
    const database = createTestDatabase();
    const release = vi.fn();
    const query = vi.fn().mockResolvedValue({ rows: [{ "?column?": 1 }] });
    vi.spyOn(database.pool, "connect").mockImplementation(
      () =>
        Promise.resolve({ query, release } as unknown as PoolClient) as unknown as ReturnType<
          typeof database.pool.connect
        >,
    );

    await expect(database.checkHealth()).resolves.toBe(true);
    expect(query).toHaveBeenCalledWith("SELECT 1");
    expect(release).toHaveBeenCalledWith(false);
  });

  it("destroys the client on query timeout so stalled probes do not exhaust the pool", async () => {
    vi.useFakeTimers();
    const database = createTestDatabase();
    const release = vi.fn();
    const query = vi.fn(() => new Promise(() => {}));
    vi.spyOn(database.pool, "connect").mockImplementation(
      () =>
        Promise.resolve({ query, release } as unknown as PoolClient) as unknown as ReturnType<
          typeof database.pool.connect
        >,
    );

    const checkPromise = database.checkHealth();
    await vi.advanceTimersByTimeAsync(3_000);

    await expect(checkPromise).resolves.toBe(false);
    expect(release).toHaveBeenCalledOnce();
    expect(release).toHaveBeenCalledWith(true);
  });

  it("releases a late-connecting client if pool.connect resolves after timeout", async () => {
    vi.useFakeTimers();
    const database = createTestDatabase();
    const release = vi.fn();
    let resolveConnect!: (client: PoolClient) => void;
    vi.spyOn(database.pool, "connect").mockImplementation(
      () =>
        new Promise<PoolClient>((resolve) => {
          resolveConnect = resolve;
        }) as unknown as ReturnType<typeof database.pool.connect>,
    );

    const checkPromise = database.checkHealth();
    await vi.advanceTimersByTimeAsync(3_000);

    await expect(checkPromise).resolves.toBe(false);
    expect(release).not.toHaveBeenCalled();

    resolveConnect({ release } as unknown as PoolClient);
    await Promise.resolve();
    expect(release).toHaveBeenCalledOnce();
    expect(release).toHaveBeenCalledWith(true);
  });
});
