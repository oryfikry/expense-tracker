import { z } from 'zod'
import { idSchema } from './finance'

export const userSchema = z.object({
  id: idSchema,
  email: z.string().email().max(320),
  displayName: z.string().trim().min(1).max(160),
  avatarUrl: z.string().url().max(2_048).nullable(),
})

export const sessionSchema = z.object({
  user: userSchema,
  csrfToken: z.string().min(32).max(256),
})

export type User = z.infer<typeof userSchema>
export type Session = z.infer<typeof sessionSchema>
