// @vitest-environment node
import { PGlite } from '@electric-sql/pglite';
import { readFile } from 'node:fs/promises';
import { afterAll, beforeAll, expect, it } from 'vitest';

const owner = '00000000-0000-4000-8000-000000000001';
const other = '00000000-0000-4000-8000-000000000002';
const bed = '00000000-0000-4000-8000-000000000003';
const migration = (name: string) => readFile(new URL(`../../supabase/migrations/${name}`, import.meta.url), 'utf8');
let db: PGlite;

const asUser = (id: string) => db.exec(`reset role; set role authenticated; select set_config('request.jwt.claim.sub', '${id}', false);`);
/** Samma väg som API:et: bara de skickade kolumnerna slås ihop med raden. */
const upsert = (body: Record<string, unknown>) => {
  const columns = Object.keys(body);
  return db.query(
    `insert into season_summaries (${columns.join(', ')})
     select ${columns.join(', ')} from json_to_record($1::json) as x(user_id uuid, bed_id uuid, year int, learnings text, grow_again text, crop_choices jsonb)
     on conflict (user_id, bed_id, year) do update set ${columns.map((column) => `${column} = excluded.${column}`).join(', ')}`,
    [JSON.stringify(body)],
  );
};
const saved = async () => (await db.query<Record<string, unknown>>('select learnings, grow_again, crop_choices from season_summaries')).rows;

beforeAll(async () => {
  db = new PGlite();
  await db.exec(`
    create role anon; create role authenticated; create schema auth;
    create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
    grant usage on schema auth to authenticated;
    create table public.beds(id uuid primary key); insert into public.beds values ('${bed}');`);
  await db.exec(await migration('20260307022148_681485fc-518c-4e31-8cf9-84ca50fdda1c.sql'));
  await db.exec(`grant all on public.season_summaries to authenticated;
    insert into season_summaries(user_id, bed_id, year, learnings, grow_again) values ('${owner}', '${bed}', 2026, 'Mer stöd', 'partly');`);
  // Ska gå att köra två gånger.
  for (let run = 0; run < 2; run++) await db.exec(await migration('20261222090000_season_crop_choices.sql'));
}, 30_000);
afterAll(() => db?.close());

it('adds the answers without touching what is already written', async () => {
  await asUser(owner);
  expect(await saved()).toEqual([{ learnings: 'Mer stöd', grow_again: 'partly', crop_choices: null }]);
  await upsert({ user_id: owner, bed_id: bed, year: 2026, crop_choices: { Tomat: 'yes', Gurka: 'no' } });
  expect(await saved()).toEqual([{ learnings: 'Mer stöd', grow_again: 'partly', crop_choices: { Tomat: 'yes', Gurka: 'no' } }]);
  await upsert({ user_id: owner, bed_id: bed, year: 2026, learnings: 'Gallra' });
  expect((await saved())[0]).toMatchObject({ learnings: 'Gallra', crop_choices: { Tomat: 'yes', Gurka: 'no' } });
  await upsert({ user_id: owner, bed_id: bed, year: 2026, crop_choices: null });
  expect((await db.query('select 1 from season_summaries where crop_choices is null')).rows).toHaveLength(1);
});

it('accepts only an object, and only from the owner', async () => {
  await asUser(owner);
  await expect(upsert({ user_id: owner, bed_id: bed, year: 2026, crop_choices: ['Tomat'] })).rejects.toThrow(/season_summaries_crop_choices_object/);
  await asUser(other);
  expect(await saved()).toEqual([]);
  await expect(upsert({ user_id: owner, bed_id: bed, year: 2026, crop_choices: { Tomat: 'no' } })).rejects.toThrow();
});
