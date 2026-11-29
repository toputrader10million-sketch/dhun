import { db } from '@/lib/db'
import { GENERATED_DDL, GENERATED_COLUMNS } from '@/lib/db-bootstrap.generated'

/**
 * Q1.1 — schema-driven lazy table bootstrap. Q3 — self-healing columns.
 *
 * Prisma `db push` can only be run from a machine with the Turso token; the
 * production database is updated lazily instead: the first API call that
 * needs storage ensures EVERY schema table exists with idempotent DDL
 * generated directly from prisma/schema.prisma (see scripts/gen-bootstrap.ts),
 * then PRAGMAs each table and ALTERs in any column an older generator (or an
 * older schema) left behind.
 *
 * History: the D34 hand-curated list omitted QueueHandoff → production 500
 * (Day 58). The list is now GENERATED from the schema, so a forgotten model
 * is impossible by construction. Q3 lesson: `CREATE TABLE IF NOT EXISTS`
 * never fixes an EXISTING table — the Q3 ListenRoom DDL shipped truncated
 * (a `}` inside a schema comment cut the model block), so production got a
 * table without `pulses`/`createdAt`/`updatedAt`. GENERATED_COLUMNS +
 * ALTER ADD COLUMN heal exactly that class. Regenerate after schema changes:
 *   bun run bootstrap:gen
 *
 * On local SQLite (already pushed) this is a no-op. Runs once per server
 * instance; failures are surfaced so routes can degrade honestly.
 */

let bootstrapPromise: Promise<boolean> | null = null

/**
 * Q3 — column self-heal. ALTER ADD COLUMN is idempotent by tolerance: a
 * missing column is added, an existing one raises "duplicate column name"
 * which we ignore. (PRAGMA table_info was avoided deliberately — raw PRAGMA
 * support differs between Prisma drivers, while $executeRawUnsafe ALTER is
 * proven on both the plain engine and the libsql driver adapter.)
 */
async function patchColumns(): Promise<void> {
  for (const [table, cols] of Object.entries(GENERATED_COLUMNS)) {
    for (const colDef of cols) {
      try {
        await db.$executeRawUnsafe(`ALTER TABLE "${table}" ADD COLUMN ${colDef}`)
      } catch {
        /* duplicate column (already patched) or table absent (DDL above made it) */
      }
    }
  }
}

export function ensureNewTables(): Promise<boolean> {
  if (!bootstrapPromise) {
    bootstrapPromise = (async () => {
      try {
        for (const sql of GENERATED_DDL) {
          await db.$executeRawUnsafe(sql)
        }
        await patchColumns()
        return true
      } catch (err) {
        console.error('[db-bootstrap] failed:', err)
        bootstrapPromise = null // allow a retry on the next request
        return false
      }
    })()
  }
  return bootstrapPromise
}
