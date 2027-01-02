import { ilike, or, type SQL } from "drizzle-orm";
import { z } from "zod";

function parseDecimal(value: unknown) {
  return typeof value === "string" && /^[1-9]\d*$/.test(value) ? Number(value) : value;
}

export const listQuerySchema = z
  .strictObject({
    page: z
      .preprocess(parseDecimal, z.int().min(1))
      .prefault(1)
      .describe("Page number, starting at 1."),
    pageSize: z
      .preprocess(parseDecimal, z.int().min(1).max(100))
      .prefault(25)
      .describe("Items per page, 1 to 100. Defaults to 25."),
    search: z
      .string()
      .max(200)
      .trim()
      .refine((value) => !value.includes("\u0000"), "Must not contain NUL bytes.")
      .optional()
      .describe("Case-insensitive literal substring."),
  })
  .refine(({ page, pageSize }) => Number.isSafeInteger((page - 1) * pageSize), {
    path: ["page"],
    message: "Page offset is too large.",
  });

export type ListQuery = z.infer<typeof listQuerySchema>;

export const paginationSchema = z.object({
  page: z.int().positive(),
  pageSize: z.int().positive(),
  total: z.int().nonnegative(),
});

export function searchColumns(
  search: string | undefined,
  ...columns: Parameters<typeof ilike>[0][]
) {
  if (!search) return undefined;
  const pattern = `%${search.replace(/[\\%_]/g, "\\$&")}%`;
  return or(...columns.map((column) => ilike(column, pattern)));
}

function pageInfo({ page, pageSize }: ListQuery, total: number) {
  return { offset: (page - 1) * pageSize, pagination: { page, pageSize, total } };
}

export function pageArray<T>(items: T[], query: ListQuery) {
  const { offset, pagination } = pageInfo(query, items.length);
  return { rows: items.slice(offset, offset + query.pageSize), pagination };
}

interface OrderedSelect<T> {
  orderBy(...columns: SQL[]): {
    limit(size: number): { offset(start: number): PromiseLike<T[]> };
  };
}

export async function pageQuery<T>(
  count: PromiseLike<number>,
  select: OrderedSelect<T>,
  query: ListQuery,
  ...order: [SQL, ...SQL[]]
) {
  const total = await count;
  const { offset, pagination } = pageInfo(query, total);
  if (offset >= total) return { rows: [], pagination };
  const rows = await select
    .orderBy(...order)
    .limit(query.pageSize)
    .offset(offset);
  return { rows, pagination };
}
