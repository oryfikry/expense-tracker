import { problemSchema } from '@budgdt/shared/contracts'

const fallbackProblem = (status, requestId) => ({
  type: 'https://budgdt.local/problems/invalid-response',
  title: 'Unexpected API response',
  status,
  code: 'internal-error',
  requestId: requestId || crypto.randomUUID(),
})

export class ApiError extends Error {
  constructor(problem) {
    super(problem.title)
    this.name = 'ApiError'
    this.problem = problem
  }

  get status() {
    return this.problem.status
  }

  get requestId() {
    return this.problem.requestId
  }
}

export const parseProblem = (value, status, requestId) => {
  const parsed = problemSchema.safeParse(value)
  return parsed.success ? parsed.data : fallbackProblem(status, requestId)
}
