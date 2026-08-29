import { z } from 'zod'
import { HttpError } from '../../lib/http-error'

const validationErrors = (error: z.ZodError) => error.issues.map((issue) => ({
  path: issue.path.join('.') || 'request',
  message: issue.message,
  code: issue.code,
}))

export const parseInput = <T>(schema: z.ZodType<T>, value: unknown): T => {
  const result = schema.safeParse(value)
  if (result.success) return result.data

  throw new HttpError({
    status: 400,
    title: 'Invalid request',
    code: 'validation-failed',
    detail: 'One or more request values are invalid.',
    errors: validationErrors(result.error),
  })
}
