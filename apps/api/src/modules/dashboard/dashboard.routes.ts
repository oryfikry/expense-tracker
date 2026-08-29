import { Elysia } from 'elysia'
import { calendarDateSchema, budgetPeriodSummarySchema, dashboardSummarySchema } from '@budgdt/shared/contracts'
import type { Env } from '../../config/env'
import type { SqliteDatabase } from '../../db/client'
import { authenticatedRequest } from '../finance/finance.http'
import { parseInput } from '../finance/finance.validation'
import { createDashboardService } from './dashboard.service'

const localCalendarDate = (date = new Date()) => {
  const pad = (value: number) => String(value).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
}

export const dashboardRoutes = (db: SqliteDatabase, env: Env) => {
  const dashboard = createDashboardService(db)

  return new Elysia()
    .get('/v1/dashboard', ({ query, request }) => {
      const date = query.date === undefined ? localCalendarDate() : parseInput(calendarDateSchema, query.date)
      return dashboardSummarySchema.parse(dashboard.summary(authenticatedRequest(request, db, env).user.id, date))
    })
    .get('/v1/dashboard/budget-period', ({ query, request }) => {
      const date = query.date === undefined ? localCalendarDate() : parseInput(calendarDateSchema, query.date)
      return budgetPeriodSummarySchema.parse(dashboard.budgetPeriod(authenticatedRequest(request, db, env).user.id, date))
    })
}
