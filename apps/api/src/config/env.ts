import { z } from 'zod'

const originSchema = z.string().url().refine((value) => {
  const url = new URL(value)
  return url.protocol === 'http:' || url.protocol === 'https:'
}, 'Origin must use http or https')

const optionalSecretSchema = z.string().min(32).optional()

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().min(1).max(65_535).default(3000),
  DATABASE_PATH: z.string().min(1).default('./data/dev.db'),
  APP_ORIGIN: originSchema.default('http://localhost:5173'),
  TRUSTED_ORIGINS: z.string().optional(),
  LOG_LEVEL: z.enum(['debug', 'info', 'warn', 'error']).default('info'),
  WEB_DIST_PATH: z.string().min(1).optional(),
  SESSION_PEPPER: optionalSecretSchema,
  SESSION_COOKIE_NAME: z.string().regex(/^[A-Za-z0-9_-]{1,64}$/).default('budgdt_session'),
  SESSION_TTL_SECONDS: z.coerce.number().int().min(300).max(60 * 60 * 24 * 30).default(60 * 60 * 24 * 14),
  LOGIN_STATE_TTL_SECONDS: z.coerce.number().int().min(60).max(900).default(600),
  GOOGLE_CLIENT_ID: z.string().min(1).max(512).optional(),
  GOOGLE_CLIENT_SECRET: optionalSecretSchema,
  GOOGLE_REDIRECT_URI: originSchema.optional(),
}).superRefine((env, context) => {
  const googleValues = [env.GOOGLE_CLIENT_ID, env.GOOGLE_CLIENT_SECRET, env.GOOGLE_REDIRECT_URI]
  const hasPartialGoogleConfig = googleValues.some(Boolean) && !googleValues.every(Boolean)

  if (hasPartialGoogleConfig) {
    context.addIssue({ code: z.ZodIssueCode.custom, path: ['GOOGLE_CLIENT_ID'], message: 'Google OIDC configuration must be complete' })
  }

  if (env.NODE_ENV === 'production') {
    for (const key of ['SESSION_PEPPER', 'GOOGLE_CLIENT_ID', 'GOOGLE_CLIENT_SECRET', 'GOOGLE_REDIRECT_URI'] as const) {
      if (!env[key]) context.addIssue({ code: z.ZodIssueCode.custom, path: [key], message: `${key} is required in production` })
    }

    if (!env.APP_ORIGIN.startsWith('https://')) {
      context.addIssue({ code: z.ZodIssueCode.custom, path: ['APP_ORIGIN'], message: 'APP_ORIGIN must use HTTPS in production' })
    }

    if (env.GOOGLE_REDIRECT_URI && !env.GOOGLE_REDIRECT_URI.startsWith('https://')) {
      context.addIssue({ code: z.ZodIssueCode.custom, path: ['GOOGLE_REDIRECT_URI'], message: 'GOOGLE_REDIRECT_URI must use HTTPS in production' })
    }
  }
})

export type Env = z.infer<typeof envSchema>

export const loadEnv = (input = Bun.env): Env => envSchema.parse(input)

export const trustedOrigins = (env: Env) => new Set([
  env.APP_ORIGIN,
  ...(env.TRUSTED_ORIGINS?.split(',').map((origin) => origin.trim()).filter(Boolean) ?? []),
])

export const hasGoogleOidcConfig = (env: Env): env is Env & Required<Pick<Env, 'SESSION_PEPPER' | 'GOOGLE_CLIENT_ID' | 'GOOGLE_CLIENT_SECRET' | 'GOOGLE_REDIRECT_URI'>> => Boolean(
  env.SESSION_PEPPER && env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET && env.GOOGLE_REDIRECT_URI,
)
