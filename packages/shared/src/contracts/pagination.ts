import { z } from 'zod'

export const DEFAULT_PAGE_LIMIT = 50
export const MAX_PAGE_LIMIT = 100

export const cursorSchema = z.string().trim().min(1).max(512)

export const pageLimitSchema = z.coerce.number()
  .int()
  .min(1)
  .max(MAX_PAGE_LIMIT)
  .default(DEFAULT_PAGE_LIMIT)

export const cursorPageQuerySchema = z.object({
  cursor: cursorSchema.optional(),
  limit: pageLimitSchema,
})

export const cursorPageSchema = <T extends z.ZodTypeAny>(item: T) => z.object({
  items: z.array(item),
  nextCursor: cursorSchema.nullable(),
})

export type CursorPageQuery = z.infer<typeof cursorPageQuerySchema>
export type CursorPage<T> = { items: T[]; nextCursor: string | null }
