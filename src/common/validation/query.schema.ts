import { z } from 'zod';

/** Converts blank query/form strings into `undefined` so optional Zod schemas treat them as omitted. */
export function emptyToUndefined(value: unknown): unknown {
  if (typeof value === 'string' && value.trim() === '') {
    return undefined;
  }
  return value;
}

/** Parses optional boolean query parameters (`true`/`false`/`1`/`0`), rejecting invalid strings. */
export const optionalBooleanQuerySchema = z
  .union([z.boolean(), z.string()])
  .optional()
  .transform((val, ctx) => {
    if (val === undefined) return undefined;
    if (typeof val === 'boolean') return val;
    const normalized = val.trim().toLowerCase();
    if (normalized === '') return undefined;
    if (normalized === 'true' || normalized === '1') return true;
    if (normalized === 'false' || normalized === '0') return false;
    ctx.addIssue({
      code: 'custom',
      message: `Invalid boolean query value: "${val}"`,
    });
    return z.NEVER;
  });

/** Standard `page` and `limit` pagination fields for list query schemas. */
export const paginationQueryFields = {
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
};

export interface PaginationMeta {
  page: number;
  limit: number;
  total: number;
  total_pages: number;
}

/** Builds standardized `snake_case` pagination metadata for list responses. */
export function buildPaginationMeta(page: number, limit: number, total: number): PaginationMeta {
  return {
    page,
    limit,
    total,
    total_pages: Math.max(1, Math.ceil(total / limit)),
  };
}
