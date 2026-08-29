import { z } from 'zod'

export const problemCodeSchema = z.enum([
  'authentication-required',
  'authorization-failed',
  'conflict',
  'database-busy',
  'idempotency-conflict',
  'invalid-request',
  'not-found',
  'session-expired',
  'service-unavailable',
  'validation-failed',
  'internal-error',
])

export const problemFieldErrorSchema = z.object({
  path: z.string().min(1).max(512),
  message: z.string().min(1).max(1_000),
  code: z.string().min(1).max(128).optional(),
})

export const problemSchema = z.object({
  type: z.string().url(),
  title: z.string().min(1),
  status: z.number().int().min(400).max(599),
  code: problemCodeSchema,
  detail: z.string().min(1).optional(),
  requestId: z.string().min(1).max(128),
  errors: z.array(problemFieldErrorSchema).optional(),
})

export type ProblemCode = z.infer<typeof problemCodeSchema>
export type ProblemFieldError = z.infer<typeof problemFieldErrorSchema>
export type Problem = z.infer<typeof problemSchema>
