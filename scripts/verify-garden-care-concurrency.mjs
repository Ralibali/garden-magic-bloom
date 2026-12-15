import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

// Run only against a fresh, disposable local PostgreSQL database.
const rawUrl = process.env.GARDEN_TEST_POSTGRES_URL;
if (!rawUrl) throw new Error('Set GARDEN_TEST_POSTGRES_URL to a fresh local garden_care_test_* database.');
const url = new URL(rawUrl);
if (!['localhost', '127.0.0.1', '[::1]'].includes(url.hostname) || !/^\/garden_care_test_[a-z0-9_]+$/.test(url.pathname)) {
  throw new Error('This test accepts only a local garden_care_test_* database.');
}
const driver = await import(process.env.GARDEN_TEST_PG_DRIVER || 'pg');
const { Client } = driver.default || driver;
const clients = Array.from({ length: 3 }, () => new Client({ connectionString: rawUrl }));
const [admin, first, second] = clients;
const owner = '00000000-0000-4000-8000-000000000001';
const bed = '00000000-0000-4000-8000-000000000002';
async function waitForLock(pid) {
  for (let attempt = 0; attempt < 80; attempt++) {
    const state = await admin.query('select wait_event_type from pg_stat_activity where pid=$1', [pid]);
    if (state.rows[0]?.wait_event_type === 'Lock') return;
    await new Promise(resolve => setTimeout(resolve, 25));
  }
  throw new Error('The competing request did not wait for the pass lock.');
}
try {
  await Promise.all(clients.map(client => client.connect()));
  const tables = await admin.query("select count(*)::int as count from pg_tables where schemaname not in ('pg_catalog', 'information_schema')");
  assert.equal(tables.rows[0].count, 0, 'Use an empty disposable database.');
  await admin.query(`
    create role anon; create role authenticated;
    create schema auth;
    create table auth.users(id uuid primary key);
    create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
    grant usage on schema auth to anon, authenticated;
    grant execute on function auth.uid() to anon, authenticated;
    insert into auth.users values('${owner}');
    create table public.beds(id uuid primary key,user_id uuid not null references auth.users,name text not null);
    insert into beds values('${bed}','${owner}','Testbädd');
  `);
  await admin.query(await readFile(new URL('../supabase/migrations/20261214220000_garden_care_passes.sql', import.meta.url), 'utf8'));
  await admin.query("select set_config('request.jwt.claim.sub',$1,false)", [owner]);
  const today = (await admin.query("select ((now() at time zone 'Europe/Stockholm')::date)::text as day")).rows[0].day;
  const created = (await admin.query('select create_garden_care_pass($1,$2,$2,$3,$3,$4) as pass', ['Testpass', today, '', JSON.stringify([{ bed_id: bed, timing: 'morning', instruction: 'Test' }, { bed_id: bed, timing: 'evening', instruction: 'Test' }])])).rows[0].pass;
  const view = (await admin.query('select read_garden_care_pass($1) as pass', [created.token])).rows[0].pass;
  const pid = (await second.query('select pg_backend_pid() as pid')).rows[0].pid;
  const statement = 'select complete_garden_care_task($1,$2,$3,$4,$5) as receipt';
  const args = [created.token, view.tasks[0].id, today, 'checked', 'Första försöket'];

  await first.query('begin; set local role anon');
  const saved = await first.query(statement, args);
  await second.query('begin; set local role anon');
  const duplicate = second.query(statement, [...args.slice(0, 3), 'watered', 'Dubbeltryck']);
  await waitForLock(pid);
  await first.query('commit');
  assert.deepEqual((await duplicate).rows[0].receipt, saved.rows[0].receipt);
  await second.query('commit');
  assert.equal((await admin.query('select count(*)::int as count from garden_care_private.rounds')).rows[0].count, 1);

  await first.query('begin; set local role authenticated');
  await first.query("select set_config('request.jwt.claim.sub',$1,true)", [owner]);
  await first.query('select revoke_garden_care_pass($1)', [created.id]);
  await second.query('begin; set local role anon');
  const afterRevoke = second.query(statement, [created.token, view.tasks[1].id, today, 'checked', 'För sent'])
    .then(() => ({ rejected: false }), error => ({ rejected: true, message: error.message }));
  await waitForLock(pid);
  await first.query('commit');
  assert.equal((await afterRevoke).rejected, true);
  await second.query('rollback');
  assert.equal((await admin.query('select read_garden_care_pass($1) as pass', [created.token])).rows[0].pass, null);
  assert.equal((await admin.query('select count(*)::int as count from garden_care_private.rounds')).rows[0].count, 1);
  console.log('PASS: two PostgreSQL connections serialize duplicate completion and revocation; one receipt, no post-revocation write.');
} finally {
  await Promise.allSettled(clients.map(async client => { await client.query('rollback').catch(() => {}); await client.end(); }));
}
