#!/usr/bin/env node
/**
 * Local database management for the wrangler-dev D1 database.
 *
 *   node scripts/local-db.mjs setup            migrate + seed the question bank (safe to re-run)
 *   node scripts/local-db.mjs backup           export everything to a dated .sql file
 *   node scripts/local-db.mjs backup --remote  same, from the production (Cloudflare) database
 *   node scripts/local-db.mjs restore <file>   replace the local DB with a backup
 *
 * Backups go to $PREPARENA_BACKUP_DIR, or ../PrepArena-backups next to the repo.
 * Stop `npm run dev` before restoring — the running API holds the database files open.
 */
import { spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const DB_NAME = 'preParena-db'
const KEEP_BACKUPS = 30

const apiDir = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const repoRoot = resolve(apiDir, '..', '..')
const backupDir = resolve(process.env.PREPARENA_BACKUP_DIR ?? join(repoRoot, '..', 'PrepArena-backups'))
const d1StateDir = join(apiDir, '.wrangler', 'state', 'v3', 'd1')
const seedSqlDir = join(apiDir, 'src', 'scripts', 'sql')

function run(command, args) {
  // shell: true resolves npx(.cmd) on Windows; quote args so paths with spaces survive
  const quoted = args.map((a) => (/\s/.test(a) ? `"${a}"` : a))
  const result = spawnSync(command, quoted, { cwd: apiDir, stdio: 'inherit', shell: true })
  if (result.status !== 0) throw new Error(`Failed: ${command} ${args.join(' ')}`)
}

const wrangler = (...args) => run('npx', ['wrangler', ...args])

function migrate() {
  wrangler('d1', 'migrations', 'apply', DB_NAME, '--local')
}

function setup() {
  migrate()
  console.log('\n→ Seeding DSA problems')
  run('npm', ['run', 'seed:local'])
  for (const file of readdirSync(seedSqlDir).filter((f) => f.endsWith('.sql')).sort()) {
    console.log(`\n→ Seeding ${file}`)
    wrangler('d1', 'execute', DB_NAME, '--local', `--file=${join(seedSqlDir, file)}`)
  }
  console.log('\n✓ Local database ready')
}

/** Local time, e.g. 2026-12-05_0018-37 */
function timestamp() {
  const d = new Date()
  const p = (n) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}_${p(d.getHours())}${p(d.getMinutes())}-${p(d.getSeconds())}`
}

function pruneOldBackups() {
  const backups = readdirSync(backupDir)
    .filter((f) => f.startsWith('preparena-') && f.endsWith('.sql'))
    .map((f) => ({ path: join(backupDir, f), mtime: statSync(join(backupDir, f)).mtimeMs }))
    .sort((a, b) => b.mtime - a.mtime)
  for (const old of backups.slice(KEEP_BACKUPS)) rmSync(old.path)
}

function backup(label = '', where = '--local') {
  mkdirSync(backupDir, { recursive: true })
  const file = join(backupDir, `preparena-${timestamp()}${label}.sql`)
  wrangler('d1', 'export', DB_NAME, where, `--output=${file}`)
  pruneOldBackups()
  console.log(`\n✓ Backup written: ${file}`)
  return file
}

/**
 * `wrangler d1 export` writes each table's CREATE followed by its rows, in
 * alphabetical order, so rows referencing a not-yet-created table (activity_log
 * → users) fail on import. Re-order: PRAGMAs, then every CREATE TABLE, then the
 * rest in original order. Rows are one line each; only CREATEs span lines.
 */
function importableDump(file) {
  const statements = []
  let current = []
  for (const line of readFileSync(file, 'utf8').split(/\r?\n/)) {
    if (!current.length && !line.trim()) continue
    current.push(line)
    if (line.trimEnd().endsWith(';')) {
      statements.push(current.join('\n'))
      current = []
    }
  }
  if (current.length) statements.push(current.join('\n'))

  const isPragma = (s) => /^PRAGMA\b/i.test(s)
  const isCreateTable = (s) => /^CREATE TABLE\b/i.test(s)
  const ordered = [
    ...statements.filter(isPragma),
    ...statements.filter(isCreateTable),
    ...statements.filter((s) => !isPragma(s) && !isCreateTable(s)),
  ]

  const out = join(tmpdir(), `preparena-restore-${process.pid}.sql`)
  writeFileSync(out, ordered.join('\n') + '\n')
  return out
}

function restore(fileArg) {
  if (!fileArg) throw new Error('Usage: npm run db:restore -- <path-to-backup.sql>')
  // INIT_CWD is where the user ran `npm run …`, so relative paths mean what they expect
  const file = resolve(process.env.INIT_CWD ?? process.cwd(), fileArg)
  if (!existsSync(file)) throw new Error(`Backup not found: ${file}`)

  const safety = backup('-before-restore')

  try {
    rmSync(d1StateDir, { recursive: true, force: true })
  } catch (err) {
    throw new Error(`Could not clear the local database (${err.code}). Stop "npm run dev" and try again.`)
  }

  const dump = importableDump(file)
  try {
    wrangler('d1', 'execute', DB_NAME, '--local', `--file=${dump}`)
    // A backup taken before newer migrations existed still needs them
    migrate()
  } catch (err) {
    throw new Error(`${err.message}\n  Restore failed. Your previous database is saved at ${safety}`)
  } finally {
    rmSync(dump, { force: true })
  }
  console.log(`\n✓ Restored from ${file}`)
  console.log(`  The database as it was before restoring is saved at ${safety}`)
}

const [command, arg] = process.argv.slice(2)
const commands = {
  setup,
  backup: () => (arg === '--remote' ? backup('-remote', '--remote') : backup()),
  restore: () => restore(arg),
}

try {
  if (!(command in commands)) throw new Error('Usage: node scripts/local-db.mjs <setup | backup | restore <file>>')
  commands[command]()
} catch (err) {
  console.error(`\n✗ ${err.message}`)
  process.exit(1)
}
