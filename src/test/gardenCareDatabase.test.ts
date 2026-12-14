// @vitest-environment node
import { PGlite } from '@electric-sql/pglite';
import { readFile } from 'node:fs/promises';
import { afterAll, beforeAll, beforeEach, expect, it } from 'vitest';

const OWNER = '00000000-0000-4000-8000-000000000001';
const OTHER = '00000000-0000-4000-8000-000000000002';
const BED = '00000000-0000-4000-8000-000000000003';
const OTHER_BED = '00000000-0000-4000-8000-000000000004';
let db: PGlite;
let today: string;
async function actor(id?: string) {
  await db.exec(`reset role; set role ${id ? 'authenticated' : 'anon'}`);
  await db.query("select set_config('request.jwt.claim.sub', $1, false)", [id || '']);
}
async function create(tasks = [{ bed_id: BED, timing: 'morning', instruction: 'Kontrollera jorden innan du vattnar.' }]) {
  const result = await db.query<{ pass: { id: string; token: string } }>(
    'select create_garden_care_pass($1,$2::date,$2::date,$3,$4,$5::jsonb) as pass',
    ['Växthuset', today, 'Vattenkannan står i skjulet.', 'Ring odlaren vid frågor.', JSON.stringify(tasks)],
  );
  return result.rows[0].pass;
}
async function read(token: string) {
  return (await db.query<{ pass: { status: string; tasks: { id: string; completion: unknown }[] } | null }>(
    'select read_garden_care_pass($1) as pass', [token],
  )).rows[0].pass;
}
async function complete(token: string, taskId: string, day = today, outcome = 'checked', note = '') {
  return (await db.query<{ result: { outcome: string; note: string } }>(
    'select complete_garden_care_task($1,$2,$3,$4,$5) as result', [token, taskId, day, outcome, note],
  )).rows[0].result;
}
beforeAll(async () => {
  db = new PGlite();
  await db.exec(`
    create role anon; create role authenticated;
    create schema auth;
    create table auth.users(id uuid primary key);
    create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
    grant usage on schema auth to anon, authenticated;
    grant execute on function auth.uid() to anon, authenticated;
    insert into auth.users values('${OWNER}'),('${OTHER}');
    create table public.beds(id uuid primary key, user_id uuid not null references auth.users, name text not null);
    insert into public.beds values('${BED}', '${OWNER}', 'Tomater'),('${OTHER_BED}', '${OTHER}', 'Privat bädd');
    alter table public.beds enable row level security;
    create policy beds_owner on public.beds for all to authenticated using(user_id=auth.uid()) with check(user_id=auth.uid());
    grant all on public.beds to authenticated;
  `);
  await db.exec(await readFile(new URL('../../supabase/migrations/20261214220000_garden_care_passes.sql', import.meta.url), 'utf8'));
  await db.exec(await readFile(new URL('../../supabase/migrations/20261214225000_garden_care_export.sql', import.meta.url), 'utf8'));
  today = (await db.query<{ today: string }>("select ((now() at time zone 'Europe/Stockholm')::date)::text as today")).rows[0].today;
}, 30000);
beforeEach(async () => {
  await db.exec('reset role; truncate garden_care_private.passes cascade;');
  await actor(OWNER);
});
afterAll(() => db?.close());

it('allows a capability holder to read only the chosen task, without garden membership or table access', async () => {
  const pass = await create();
  expect(pass.token).toMatch(/^[a-f0-9]{64}$/);
  await actor();
  const view = await read(pass.token);
  expect(view).toMatchObject({ status: 'active', tasks: [{ bed_name: 'Tomater', instruction: 'Kontrollera jorden innan du vattnar.' }] });
  expect(JSON.stringify(view)).not.toContain(OWNER);
  expect(JSON.stringify(view)).not.toContain(BED);
  expect(JSON.stringify(view)).not.toContain('Privat bädd');
  await expect(db.query('select * from garden_care_private.passes')).rejects.toThrow();
  await expect(db.query('select * from beds')).rejects.toThrow();
  await expect(db.query('select list_garden_care_passes()')).rejects.toThrow();
  expect(await read('a'.repeat(64))).toBeNull();
  expect(await read('bad')).toBeNull();
});
it('rejects another owner’s bed and rolls back an entire mixed task creation', async () => {
  await expect(create([{ bed_id: BED, timing: 'morning', instruction: 'OK' }, { bed_id: OTHER_BED, timing: 'evening', instruction: 'Fel bädd' }])).rejects.toThrow();
  expect((await db.query<{ passes: unknown[] }>('select list_garden_care_passes() as passes')).rows[0].passes).toEqual([]);
  await actor();
  await expect(create()).rejects.toThrow();
});
it('stores a completion once, returns the first receipt on retry and prevents cross-pass task writes', async () => {
  const first = await create(), second = await create();
  const firstTask = (await read(first.token))!.tasks[0].id;
  const otherTask = (await read(second.token))!.tasks[0].id;
  await actor();
  await expect(complete(first.token, otherTask)).rejects.toThrow();
  const receipts = await Promise.all([
    complete(first.token, firstTask, today, 'checked', 'Fuktig jord.'),
    complete(first.token, firstTask, today, 'watered', 'Dubbeltryck.'),
  ]);
  expect(receipts[0]).toEqual(receipts[1]);
  expect(receipts[0]).toMatchObject({ outcome: 'checked', note: 'Fuktig jord.' });
  await db.exec('reset role');
  expect((await db.query<{ count: number }>('select count(*)::int as count from garden_care_private.rounds')).rows[0].count).toBe(1);
});
it('rejects a stale day, invalid result and empty problem report without recording completion', async () => {
  const pass = await create(), task = (await read(pass.token))!.tasks[0].id;
  await actor();
  await expect(complete(pass.token, task, '2000-01-01')).rejects.toThrow();
  await expect(complete(pass.token, task, today, 'invented')).rejects.toThrow();
  await expect(complete(pass.token, task, today, 'problem', '   ')).rejects.toThrow();
  await expect(complete(pass.token, task, today, 'checked', 'x'.repeat(601))).rejects.toThrow();
  expect((await read(pass.token))!.tasks[0].completion).toBeNull();
});
it('gives only the owner the report and revocation, then immediately blocks reads and writes', async () => {
  const pass = await create(), task = (await read(pass.token))!.tasks[0].id;
  await actor();
  await complete(pass.token, task, today, 'problem', 'Slangen läcker. Jag ringde.');
  await actor(OTHER);
  expect((await db.query<{ passes: unknown[] }>('select list_garden_care_passes() as passes')).rows[0].passes).toEqual([]);
  await expect(db.query('select revoke_garden_care_pass($1)', [pass.id])).rejects.toThrow();
  await actor(OWNER);
  const rows = (await db.query<{ passes: { recent_rounds: { note: string }[] }[] }>('select list_garden_care_passes() as passes')).rows[0].passes;
  expect(rows[0].recent_rounds[0].note).toBe('Slangen läcker. Jag ringde.');
  await db.query('select revoke_garden_care_pass($1)', [pass.id]);
  await actor();
  expect(await read(pass.token)).toBeNull();
  await expect(complete(pass.token, task)).rejects.toThrow();
});
it('withholds instructions before the start and blocks reads and writes after expiry', async () => {
  const pass = await create(), task = (await read(pass.token))!.tasks[0].id;
  await db.exec('reset role');
  await db.query('update garden_care_private.passes set starts_on=$1::date+1, ends_on=$1::date+2 where id=$2', [today, pass.id]);
  await actor();
  expect(await read(pass.token)).toEqual({ status: 'scheduled', starts_on: expect.any(String), ends_on: expect.any(String) });
  await expect(complete(pass.token, task)).rejects.toThrow();
  await db.exec('reset role');
  await db.query('update garden_care_private.passes set starts_on=$1::date-2, ends_on=$1::date-1 where id=$2', [today, pass.id]);
  await actor();
  expect(await read(pass.token)).toBeNull();
  await expect(complete(pass.token, task)).rejects.toThrow();
});
it('rejects invalid date windows, empty tasks and duplicate bed/round pairs atomically', async () => {
  await expect(db.query('select create_garden_care_pass($1,$2::date,$2::date+90,$3,$4,$5::jsonb)', ['Pass', today, '', '', JSON.stringify([{ bed_id: BED, timing: 'morning', instruction: 'OK' }])])).rejects.toThrow();
  await expect(create([])).rejects.toThrow();
  await expect(create([{ bed_id: BED, timing: 'morning', instruction: 'OK' }, { bed_id: BED, timing: 'morning', instruction: 'Dublett' }])).rejects.toThrow();
  expect((await db.query<{ passes: unknown[] }>('select list_garden_care_passes() as passes')).rows[0].passes).toEqual([]);
});
it('removes a deleted bed from future caretaker tasks while retaining the owner’s completion report', async () => {
  const pass = await create(), task = (await read(pass.token))!.tasks[0].id;
  await complete(pass.token, task);
  await db.query('delete from beds where id=$1', [BED]);
  await actor();
  expect((await read(pass.token))!.tasks).toEqual([]);
  await expect(complete(pass.token, task)).rejects.toThrow();
  await actor(OWNER);
  const rows = (await db.query<{ passes: { recent_rounds: unknown[] }[] }>('select list_garden_care_passes() as passes')).rows[0].passes;
  expect(rows[0].recent_rounds).toHaveLength(1);
  await db.query('insert into beds(id,user_id,name) values($1,$2,$3)', [BED, OWNER, 'Tomater']);
});

it('exports every owned round in bounded pass pages without exposing capability hashes or another owner', async () => {
  const first = await create(), second = await create();
  const task = (await read(first.token))!.tasks[0].id;
  await db.exec('reset role');
  await db.query('insert into garden_care_private.rounds(pass_id,task_id,care_day,outcome,note) select $1,$2,$3::date-n,\'checked\',\'Historik\' from generate_series(0,24) n', [first.id, task, today]);
  await actor(OWNER);
  const all: { id: string; rounds: unknown[] }[] = [];
  let cursor: string | null = null;
  for (;;) {
    const page = (await db.query<{ rows: { id: string; rounds: unknown[] }[] }>('select export_garden_care_passes($1) as rows', [cursor])).rows[0].rows;
    if (!page.length) break;
    expect(page).toHaveLength(1);
    all.push(...page); cursor=page[0].id;
  }
  expect(all.map(pass => pass.id).sort()).toEqual([first.id,second.id].sort());
  expect(all.find(pass => pass.id===first.id)?.rounds).toHaveLength(25);
  expect(JSON.stringify(all)).not.toContain('token_hash');
  expect(JSON.stringify(all)).not.toContain(first.token);
  await actor(OTHER);
  expect((await db.query<{ rows: unknown[] }>('select export_garden_care_passes() as rows')).rows[0].rows).toEqual([]);
  await actor();
  await expect(db.query('select export_garden_care_passes()')).rejects.toThrow();
});
