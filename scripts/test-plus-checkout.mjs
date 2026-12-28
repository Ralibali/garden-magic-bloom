// Kör från projektroten med Node 24. Inga nätverksanrop eller riktiga betaltjänster.
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';

const read = file => stripTypeScriptTypes(
  readFileSync('supabase/functions/' + file + '.ts', 'utf8')
    .replace(/^import .*;$/gm, '').replace(/^export /gm, ''),
);
const code = ['_shared/gardenOwner','_shared/gardenBilling','_shared/subscriptionAccess','create-checkout/index'].filter(name => existsSync('supabase/functions/' + name + '.ts')).map(read).join('\n');
const price = 'yearly_test';
const user = { id: 'user-id', email: 'person@example.invalid', email_confirmed_at: '2025-01-01' };
const customer = { id: 'customer-one', email: user.email, metadata: { app: 'odlingsdagboken', user_id: user.id } };
const day = 86400;
const now = Math.floor(Date.now() / 1000);
const annualPrice = {
  id: price, active: true, currency: 'sek', unit_amount: 9900, unit_amount_decimal: '9900',
  type: 'recurring', billing_scheme: 'per_unit', transform_quantity: null, custom_unit_amount: null,
  recurring: { interval: 'year', interval_count: 1, usage_type: 'licensed' },
};
const lines = (changes = {}) => ({ has_more: false, data: [{ price: { ...annualPrice, ...changes }, quantity: 1 }] });
const signup = daysLeft => ({
  subscription_status: 'premium',
  created_at: new Date((now + (daysLeft - 14) * day) * 1000).toISOString(),
  premium_expires_at: new Date((now + daysLeft * day) * 1000).toISOString(),
});
const sub = status => ({
  id: 'subscription', metadata: { app: 'odlingsdagboken', user_id: user.id }, status,
  items: { data: [{ price: { id: price }, current_period_end: now + day }] },
});

function setup({
  account = user, customers = [], subscriptions = {}, bundle = false, profile = signup(8),
  bindings = [], pending = [], fail = false, due = 0, state = 'open', reread = {},
} = {}) {
  let serve;
  const calls = [];
  const sessions = new Map();
  class Stripe {
    customers = {
      list: () => list(customers),
      retrieve: async id => customers.find(c => c.id === id),
    };
    subscriptions = { list: args => list((subscriptions[args.customer] || []).map(x => ({ customer: args.customer, ...x }))) };
    invoices = { list: () => list([]) };
    checkout = { sessions: {
      list: args => list(pending.filter(row => !args.customer_details || row.customer_details?.email === args.customer_details.email)),
      create: async (data, options) => {
        calls.push({ data, options });
        if (fail) throw new Error('confidential exception');
        const key = options?.idempotencyKey || String(calls.length);
        if (!sessions.has(key)) sessions.set(key, {
          id: key, url: 'https://checkout.stripe.com/test', amount_total: due,
          client_reference_id: user.id, customer: data.customer || null, status: state, expires_at: now + day,
          line_items: lines(),
          currency: 'sek', mode: 'subscription', metadata: data.metadata,
        });
        return sessions.get(key);
      },
      retrieve: async (id, opts) => {
        if (!opts?.expand?.includes('line_items')) throw new Error('missing line items');
        return { ...(sessions.get(id) || pending.find(row => row.id === id)), ...reread };
      },
    } };
  }
  function list(data) {
    return Object.assign(Promise.resolve({ data, has_more: false }), {
      async *[Symbol.asyncIterator]() { yield* data; },
    });
  }
  const client = {
    auth: { getUser: async () => ({ data: { user: account } }) },
    from: table => ({ select: () => ({ eq: (field, value) => table === 'profiles'
      ? { single: async () => ({ data: profile }) }
      : (() => {
          const data = bindings.map(row => ({ user_id: user.id, ...row })).filter(x => x[field] === value);
          return { data, count: data.length, maybeSingle: async () => ({ data: data[0] ?? null }) };
        })() }) }),
  };
  runInNewContext(code, {
    serve: fn => { serve = fn; }, Response, Error, URL, Deno: { env: { get: () => 'test' } },
    createClient: () => client, Stripe, GARDEN_YEARLY_PRICE: price,
    readBundleAccess: async () => ({ active: bundle }),
  }, { timeout: 1000, codeGeneration: { strings: false, wasm: false } });
  const request = (body = { priceId: price }, origin = 'https://odlingsdagboken.com') =>
    serve(new Request('https://example.invalid/', {
      method: 'POST', headers: { authorization: 'Bearer test', origin }, body: JSON.stringify(body),
    }));
  return { request, calls, sessions };
}

for (const customers of [[], [customer]]) {
  test('Tidigare löfte om 14 fria dagar med ' + customers.length + ' befintliga kunder', async () => {
    const { request, calls, sessions } = setup({ customers });
    const results = await Promise.all([request(), request(undefined, 'https://www.odlingsdagboken.com')]);
    assert.ok(results.every(r => r.ok));
    assert.equal((await results[0].json()).offer, 'plus-trial-v1');
    const { data, options } = calls[0];
    assert.equal(data.subscription_data.trial_period_days, 14);
    assert.equal(data.subscription_data.metadata.user_id, user.id);
    assert.equal(data.line_items[0].price, price);
    assert.equal(data.client_reference_id, user.id);
    assert.ok(options.idempotencyKey);
    assert.equal(sessions.size, 1);
    assert.deepEqual(calls[0], calls[1]);
  });
}

for (const status of ['active', 'trialing', 'past_due', 'unpaid', 'paused', 'incomplete', 'canceled']) {
  test('Inget nytt standardköp vid ' + status + ' på andra kundposten', async () => {
    const { request, calls } = setup({
      customers: [customer, { ...customer, id: 'second' }], subscriptions: { second: [sub(status)] },
    });
    assert.equal((await request()).status, 409);
    assert.equal(calls.length, 0);
  });
}

test('Kontobindning fungerar även efter e-postbyte', async () => {
  const { request, calls } = setup({
    bindings: [{ customer_id: 'previous', subscription_id: 'subscription' }],
    subscriptions: { previous: [sub('active')] },
  });
  assert.equal((await request()).status, 409);
  assert.equal(calls.length, 0);
});

for (const [label, config, body] of [
  ['kombopaket', { bundle: true }], ['utloggad', { account: null }],
  ['ej verifierad', { account: { ...user, email_confirmed_at: null } }],
  ['okänd plan', {}, { priceId: 'other' }], ['saknad profil', { profile: null }],
  ['pågående förmån', { profile: { ...signup(8), premium_expires_at: null } }],
]) test('Inget kassaanrop för ' + label, async () => {
  const { request, calls } = setup(config);
  assert.equal((await request(body)).ok, false);
  assert.equal(calls.length, 0);
});

for (const [label, config] of [
  ['råfel', { fail: true }], ['betalning vid provstart', { due: 9900 }], ['stängd kassa', { state: 'complete' }],
]) test('Ingen länk eller privat information vid ' + label, async () => {
  const result = await setup(config).request();
  assert.equal(result.ok, false);
  assert.doesNotMatch(await result.text(), /confidential|checkout\.stripe|example\.invalid/);
});

test('Upprepad beställning till samma avslutade abonnemang måste godkännas separat', async () => {
  const prior = setup({
    profile: signup(-30), due: 9900, customers: [customer], subscriptions: { [customer.id]: [sub('canceled')] },
  });
  const denied = await prior.request();
  assert.equal(denied.status, 409);
  assert.equal((await denied.json()).code, 'returning_customer');
  assert.equal(prior.calls.length, 0);
  const confirmed = await prior.request({ priceId: price, offer: 'renew-now-99-v1' });
  assert.equal(confirmed.status, 200);
  assert.equal((await confirmed.json()).offer, 'renew-now-99-v1');
  assert.equal(prior.calls.length, 1);
  assert.equal(prior.calls[0].data.subscription_data.trial_period_days, undefined);
});

test('Återköpsval kan aldrig förkorta ett utlovat prov', async () => {
  for (const prior of [false, true]) {
    const { request, calls } = setup({
      customers: [customer], subscriptions: { [customer.id]: prior ? [sub('canceled')] : [] },
    });
    const answer = await request({ priceId: price, offer: 'renew-now-99-v1' });
    assert.equal(answer.ok, false);
    assert.equal(calls.length, 0);
  }
});

test('Historik måste gå att verifiera', async () => {
  const { request, calls } = setup({ bindings: [{ customer_id: 'gone', subscription_id: 'gone' }] });
  assert.equal((await request()).status, 409);
  assert.equal(calls.length, 0);
});

test('Bara uttryckligen bunden kund får återanvändas', async () => {
  const linked = { id: 'linked', email: user.email, metadata: { app: 'odlingsdagboken', user_id: user.id } };
  const other = { ...linked, id: 'another', metadata: { ...linked.metadata, user_id: 'other' } };
  const unrelated = { ...sub('active'), metadata: { app: 'unrelated' } };
  const { request, calls } = setup({
    customers: [other, linked], subscriptions: { another: [unrelated] },
  });
  assert.equal((await request()).status, 200);
  assert.equal(calls[0].data.customer, linked.id);
  assert.equal(calls[0].data.customer_email, undefined);
});

test('Känt kundnummer på tidigare obunden e-postadress ger inga sparade betalsätt', async () => {
  const { request, calls } = setup({ customers: [{ ...customer, metadata: {} }] });
  assert.equal((await request()).status, 409);
  assert.equal(calls.length, 0);
});

test('Ett utgånget registreringsprov ger fortfarande provperioden som utlovats i gamla kassan', async () => {
  const { request, calls } = setup({ profile: signup(-30) });
  assert.equal((await request()).status, 200);
  assert.equal(calls[0].data.subscription_data.trial_period_days, 14);
});

test('Utestående prenumeration får aldrig kringgås med återköpsval', async () => {
  const { request, calls } = setup({
    profile: signup(-30), customers: [customer], subscriptions: { [customer.id]: [sub('active')] },
  });
  assert.equal((await request({ priceId: price, offer: 'renew-now-99-v1' })).status, 409);
  assert.equal(calls.length, 0);
});

test('Tidigare öppen kassa med okända villkor stoppas', async () => {
  const { request, calls } = setup({ pending: [{ mode: 'subscription', client_reference_id: user.id }] });
  assert.equal((await request()).status, 409);
  assert.equal(calls.length, 0);
});

test('Kundkoppling räcker för att stoppa öppen kassa även utan e-post och referens', async () => {
  const { request, calls } = setup({
    customers: [customer], pending: [{ mode: 'subscription', customer: customer.id }],
  });
  assert.equal((await request()).status, 409);
  assert.equal(calls.length, 0);
});

const openSession = {
  url: 'https://checkout.stripe.com/pending', id: 'pending', mode: 'subscription', status: 'open',
  currency: 'sek', amount_total: 0, expires_at: now + day, client_reference_id: user.id, line_items: lines(),
  metadata: { app: 'odlingsdagboken', user_id: user.id, offer: 'plus-trial-v1' },
};

test('Återanvänd kontrollerad öppen kassa även om kundens e-post saknas i customer_details', async () => {
  const { request, calls } = setup({ pending: [openSession] });
  assert.equal((await (await request()).json()).url, openSession.url);
  assert.equal(calls.length, 0);
});

for (const reuse of [false, true]) {
  for (const [label, reread] of [
    ['inaktivt pris', { line_items: lines({ active: false }) }],
    ['okänd prisstatus', { line_items: lines({ active: undefined }) }],
    ['blank länk', { url: '   ' }],
    ['saknad sökväg', { url: 'https://checkout.stripe.com/?session=test' }],
    ['tom sökväg', { url: 'https://checkout.stripe.com/%20' }],
    ['fel värd', { url: 'https://checkout.stripe.com.example.invalid/test' }],
    ['fel protokoll', { url: 'http://checkout.stripe.com/test' }],
    ['användarnamn', { url: 'https://example.invalid@checkout.stripe.com/test' }],
    ['fel port', { url: 'https://checkout.stripe.com:8080/test' }],
    ['fel årsbelopp', { line_items: lines({ unit_amount: 19900, unit_amount_decimal: '19900' }) }],
    ['öresfraktion', { line_items: lines({ unit_amount_decimal: '9900.1' }) }],
    ['fel valuta', { line_items: lines({ currency: 'eur' }) }],
    ['engångspris', { line_items: lines({ type: 'one_time', recurring: null }) }],
    ['månadspris', { line_items: lines({ recurring: { ...annualPrice.recurring, interval: 'month' } }) }],
    ['tvåårsperiod', { line_items: lines({ recurring: { ...annualPrice.recurring, interval_count: 2 } }) }],
    ['rörligt pris', { line_items: lines({ recurring: { ...annualPrice.recurring, usage_type: 'metered' } }) }],
    ['trappstegspris', { line_items: lines({ billing_scheme: 'tiered' }) }],
    ['omräkning', { line_items: lines({ transform_quantity: { divide_by: 2, round: 'down' } }) }],
    ['ofullständig prisrad', { line_items: { data: [{ price: { id: price }, quantity: 1 }], has_more: false } }],
    ['ytterligare prisrad', { line_items: { data: [...lines().data, ...lines().data], has_more: false } }],
    ['ej visade rader', { line_items: { ...lines(), has_more: true } }],
    ['utgången session', { expires_at: now }],
    ['okänd sluttid', { expires_at: null }],
  ]) test((reuse ? 'Återanvänd' : 'Ny') + ' kassa ger ingen länk vid ' + label, async () => {
    const { request, calls } = setup({ pending: reuse ? [openSession] : [], reread });
    const response = await request();
    assert.equal(response.ok, false);
    assert.equal((await response.json()).url, undefined);
    assert.equal(calls.length, reuse ? 0 : 1);
  });
}

test('Kassalänkar som tillhör andra ignoreras', async () => {
  const { request, calls } = setup({ pending: [{ mode: 'subscription', client_reference_id: 'other' }] });
  assert.equal((await request()).status, 200);
  assert.equal(calls.length, 1);
});

test('Blandad kund får inte återanvändas även med kundmetadata', async () => {
  const { request, calls } = setup({
    customers: [customer], subscriptions: { [customer.id]: [{ ...sub('active'), metadata: { app: 'another' } }] },
  });
  assert.equal((await request()).status, 409);
  assert.equal(calls.length, 0);
});

test('Verifierad fakturakoppling återanvänds även utan kundmetadata', async () => {
  const { request, calls } = setup({
    customers: [{ ...customer, metadata: {} }], profile: signup(-30), due: 9900,
    bindings: [{ customer_id: customer.id, subscription_id: 'subscription' }],
    subscriptions: { [customer.id]: [{ ...sub('canceled'), metadata: {} }] },
  });
  assert.equal((await request({ priceId: price, offer: 'renew-now-99-v1' })).status, 200);
  assert.equal(calls[0].data.customer, customer.id);
});

for (const [label, overrides] of [
  ['tidigare e-postadress', { customer_email: 'previous@example.invalid' }],
  ['annan årsplan', { line_items: lines({ id: 'other' }) }],
  ['fler produkter', { line_items: { data: [{ price: annualPrice, quantity: 2 }], has_more: false } }],
  ['annan kopplad kund', { customer: 'other' }],
]) test('Stäng kassan vid ' + label + ' utan ny session', async () => {
  const { request, calls } = setup({ pending: [{ ...openSession, ...overrides }] });
  assert.equal((await request()).ok, false);
  assert.equal(calls.length, 0);
});
