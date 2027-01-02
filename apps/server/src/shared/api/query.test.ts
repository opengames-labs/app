import { sql } from "drizzle-orm";
import { PgDialect } from "drizzle-orm/pg-core";
import { describe, expect, it, vi } from "vitest";
import { listQuerySchema, pageArray, pageQuery, searchColumns } from "./query.ts";

const pgDialect = new PgDialect();

function createSelectStub<T>(rows: T[]) {
  const offset = vi.fn(async () => rows);
  const limit = vi.fn(() => ({ offset }));
  const orderBy = vi.fn(() => ({ limit }));
  return { select: { orderBy }, orderBy, limit, offset };
}

describe("listQuerySchema", () => {
  it("applies defaults and trims valid inputs", () => {
    expect(listQuerySchema.parse({})).toEqual({ page: 1, pageSize: 25 });
    expect(listQuerySchema.parse({ page: "2", pageSize: "50", search: "  grid  " })).toEqual({
      page: 2,
      pageSize: 50,
      search: "grid",
    });
  });

  it.each([
    { page: "0" },
    { page: "1.5" },
    { page: "1e2" },
    { page: "0x10" },
    { page: "9007199254740991" },
    { pageSize: "101" },
    { pageSize: ["1", "2"] },
    { search: "a".repeat(201) },
    { search: "grid\u0000duel" },
  ])("rejects invalid query %j", (input) => {
    expect(listQuerySchema.safeParse(input).success).toBe(false);
  });
});

describe("searchColumns", () => {
  it("returns undefined for empty search", () => {
    expect(searchColumns(undefined, sql`name`)).toBeUndefined();
    expect(searchColumns("", sql`name`)).toBeUndefined();
  });

  it("escapes %, _, and backslash across all columns", () => {
    const expr = searchColumns("a%_\\", sql`game_id`, sql`name`);
    const compiled = expr ? pgDialect.sqlToQuery(expr) : undefined;
    expect(compiled).toMatchObject({
      sql: expect.stringMatching(/ilike \$1.*ilike \$2/),
      params: ["%a\\%\\_\\\\%", "%a\\%\\_\\\\%"],
    });
  });
});

describe("pageArray", () => {
  it("returns a partial last page without truncating the filtered total", () => {
    expect(pageArray(["a", "b", "c"], { page: 2, pageSize: 2 })).toEqual({
      rows: ["c"],
      pagination: { page: 2, pageSize: 2, total: 3 },
    });
  });

  it("returns empty rows when offset is at or past total", () => {
    expect(pageArray(["a", "b"], { page: 2, pageSize: 2 })).toEqual({
      rows: [],
      pagination: { page: 2, pageSize: 2, total: 2 },
    });
  });
});

describe("pageQuery", () => {
  it.each([0, 5])("skips ordering and fetching when offset reaches total (%i)", async (total) => {
    const { select, orderBy, limit, offset } = createSelectStub(["unused"]);
    const page = { page: 2, pageSize: 5 };

    const result = await pageQuery(Promise.resolve(total), select, page, sql`id asc`);

    expect(result).toEqual({ rows: [], pagination: { ...page, total } });
    expect(orderBy).not.toHaveBeenCalled();
    expect(limit).not.toHaveBeenCalled();
    expect(offset).not.toHaveBeenCalled();
  });

  it("orders and fetches the requested page when offset is below total", async () => {
    const { select, orderBy, limit, offset } = createSelectStub(["k", "l"]);
    const page = { page: 3, pageSize: 5 };
    const orderA = sql`name asc`;
    const orderB = sql`id asc`;

    const result = await pageQuery(Promise.resolve(12), select, page, orderA, orderB);

    expect(result).toEqual({ rows: ["k", "l"], pagination: { page: 3, pageSize: 5, total: 12 } });
    expect(orderBy).toHaveBeenCalledWith(orderA, orderB);
    expect(limit).toHaveBeenCalledWith(5);
    expect(offset).toHaveBeenCalledWith(10);
  });
});
