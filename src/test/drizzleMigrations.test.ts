// @vitest-environment node
// Lovable applies drizzle/migrations in journal order. Each entry must be a
// byte-identical copy of its supabase/migrations file, so both histories run
// the same SQL, and the runner owns the transaction.
import { createHash } from 'node:crypto'
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

const journal = JSON.parse(readFileSync('drizzle/migrations/meta/_journal.json', 'utf8')) as {
  entries: { idx: number; when: number; tag: string }[]
}
const sha = (path: string) => createHash('sha256').update(readFileSync(path)).digest('hex')
const supabaseFiles = readdirSync('supabase/migrations')

describe('Drizzle migration history', () => {
  it('lists every migration once, in order', () => {
    journal.entries.forEach((entry, i) => {
      expect(entry.idx).toBe(i)
      expect(entry.tag.startsWith(String(i).padStart(4, '0') + '_')).toBe(true)
      if (i > 0) expect(entry.when).toBeGreaterThan(journal.entries[i - 1].when)
      expect(existsSync(`drizzle/migrations/${entry.tag}.sql`)).toBe(true)
      expect(existsSync(`drizzle/migrations/meta/${entry.tag.slice(0, 4)}_snapshot.json`)).toBe(true)
    })
  })

  it('chains the snapshots', () => {
    const snapshots = journal.entries.map((e) =>
      JSON.parse(readFileSync(`drizzle/migrations/meta/${e.tag.slice(0, 4)}_snapshot.json`, 'utf8')) as { id: string; prevId: string })
    snapshots.slice(1).forEach((snapshot, i) => expect(snapshot.prevId).toBe(snapshots[i].id))
  })

  it.each(journal.entries.map((e) => e.tag))('%s matches its Supabase migration and opens no transaction', (tag) => {
    const source = supabaseFiles.find((file) => file.endsWith(`_${tag.slice(5)}.sql`))
    expect(source).toBeDefined()
    expect(sha(`drizzle/migrations/${tag}.sql`)).toBe(sha(`supabase/migrations/${source}`))
    expect(readFileSync(`drizzle/migrations/${tag}.sql`, 'utf8')).not.toMatch(/^\s*(begin|commit|start transaction)\s*;/im)
  })

  it('applies the premium, referral and upload migration after the garden-care export', () => {
    const tags = journal.entries.map((e) => e.tag)
    expect(tags.indexOf('0002_admin_premium_and_import_limits')).toBeGreaterThan(tags.indexOf('0001_garden_care_export'))
  })
})
