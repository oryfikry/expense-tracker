import { loadEnv } from '../config/env'
import { openDatabase } from './client'
import { migrate, migrationStatus } from './migrate'

const command = Bun.argv[2]
const env = loadEnv()
const db = openDatabase(env.DATABASE_PATH)

try {
  if (command === 'migrate') {
    const status = migrate(db)
    console.log(`Applied ${status.filter((migration) => migration.state === 'applied').length} migrations.`)
  } else if (command === 'status') {
    console.table(migrationStatus(db).map(({ name, state, appliedAt }) => ({ name, state, appliedAt: appliedAt ?? '—' })))
  } else if (command === 'seed') {
    console.log('No seed data is applied automatically. Browser demo fixtures remain local-only.')
  } else {
    throw new Error('Use one of: migrate, status, seed')
  }
} finally {
  db.close()
}
