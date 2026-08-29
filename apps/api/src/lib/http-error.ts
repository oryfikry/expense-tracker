import type { ProblemCode, ProblemFieldError } from '@budgdt/shared/contracts'

export class HttpError extends Error {
  readonly status: number
  readonly code: ProblemCode
  readonly title: string
  readonly detail?: string
  readonly errors?: ProblemFieldError[]

  constructor({
    status,
    code,
    title,
    detail,
    errors,
  }: {
    status: number
    code: ProblemCode
    title: string
    detail?: string
    errors?: ProblemFieldError[]
  }) {
    super(title)
    this.name = 'HttpError'
    this.status = status
    this.code = code
    this.title = title
    this.detail = detail
    this.errors = errors
  }
}
