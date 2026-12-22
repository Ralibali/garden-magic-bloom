// Kör från projektroten med Node 24. Endast lokala testdubbleringar.
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';

const read = file => {
  const path = 'supabase/functions/' + file + '.ts';
  if (!existsSync(path) && file === '_shared/gardenOwner') return '';
  return stripTypeScriptTypes(readFileSync(path, 'utf8').replace(/^import .*;$/gm, '').replace(/^export /gm, ''));
};
const base = ['_shared/gardenBilling','_shared/subscriptionAccess','_shared/gardenOwner'].map(read).join('\n');
const price = 'yearly_test';
const user = { id: 'my-account', email: 'account@example.invalid', email_confirmed_at: '2025-01-01' };
const metadata = { app: 'odlingsdagboken', user_id: user.id };
const customer = { id: 'linked', email: user.email };
const binding = { customer_id: 'linked', subscription_id: 'sub', user_id: user.id };
const sub = { id: 'sub', customer: 'linked', metadata, status: 'active', items: {
  data: [{ price: { id: price }, current_period_end: Math.floor(Date.now()/1000) + 3600 }],
} };

async function simulate(name, {
  links = [binding], subscriptions = [sub], known = [customer],
  invoices = [], identity = user, reject = false,
} = {}) {
  const portals = [], updates = [], mail = [];
  let invoke;
  const list = data => Object.assign(Promise.resolve({ data, has_more: false }), {
    async *[Symbol.asyncIterator]() { yield* data; },
  });
  class Stripe {
    customers = {
      list: () => list(known),
      retrieve: async id => known.find(c => c.id === id) || { id, deleted: true },
    };
    subscriptions = {
      list: args => list(subscriptions.filter(x => x.customer === args.customer)),
      retrieve: async id => subscriptions.find(x => x.id === id),
    };
    invoices = { list: () => list(invoices) };
    webhooks = { constructEventAsync: async () => {
      if (reject) throw new Error('test');
      return { type: 'customer.subscription.updated', data: { object: sub } };
    } };
    billingPortal = { sessions: { create: async data => {
      portals.push(data);
      return { url: 'https://example.invalid/portal' };
    } } };
  }
  const client = {
    auth: { getUser: async () => ({ data: { user: identity } }) },
    from: table => ({ select: () => ({ eq: (field, value) => {
      if (table === 'profiles') return { single: async () => ({ data: { subscription_status: 'free' } }) };
      const data = links.filter(x => x[field] === value);
      return { data, count: data.length, maybeSingle: async () => ({ data: data[0] || null }) };
    } }) }),
    rpc: async (method, body) => {
      if (method === 'resolve_garden_billing_email') { mail.push(body); return { data: user.id }; }
      updates.push(body);
      return {};
    },
  };
  runInNewContext(base + '\n' + read(name + '/index'), {
    serve: fn => { invoke = fn; }, Response, Error, Deno: { env: { get: () => 'test' } },
    createClient: () => client, Stripe, GARDEN_YEARLY_PRICE: price,
    readBundleAccess: async () => ({ active: false }), console: { error() {} },
  }, { timeout: 1000, codeGeneration: { strings: false, wasm: false } });
  const result = await invoke(new Request('https://example.invalid/', {
    method: 'POST', headers: { authorization: 'Bearer test', origin: 'https://example.invalid', 'stripe-signature': 'mock' },
  }));
  return { portals, updates, mail, result };
}

test('Portalen väljer verifierad bindning vid två likadana e-postadresser och låser returen', async () => {
  const { portals } = await simulate('customer-portal', { known: [{ ...customer, id: 'other' }, customer] });
  assert.equal(portals.length, 1);
  assert.equal(portals[0].customer, 'linked');
  assert.equal(portals[0].return_url, 'https://odlingsdagboken.com/app/premium');
});

for (const [label, args] of [
  ['obunden', { links: [] }],
  ['kundkonflikt', { known: [{ ...customer, metadata: { ...metadata, user_id: 'else' } }] }],
  ['annat konto', { subscriptions: [sub, { ...sub, id: 'sub2', metadata: { ...metadata, user_id: 'else' } }] }],
  ['annan tjänst', { subscriptions: [sub, { ...sub, id: 'sub2', metadata: { app: 'other' } }] }],
  ['annan produkt', { subscriptions: [{ ...sub, items: { data: [...sub.items.data, { price: { id: 'other' } }] } }] }],
  ['annan faktura', { invoices: [{ parent: { subscription_details: { subscription: 'another' } } }] }],
  ['annan bindning', { links: [binding, { ...binding, user_id: 'someone-else', subscription_id: 'another' }] }],
  ['obekräftat konto', { identity: { ...user, email_confirmed_at: null } }],
]) test('Portalen stoppar ' + label, async () => {
  const { portals, result } = await simulate('customer-portal', args);
  assert.equal(portals.length, 0);
  assert.equal(result.ok, false);
  assert.match(await result.text(), /info@auroramedia.se/);
});

for (const handler of ['check-subscription', 'stripe-webhook']) {
  test(handler + ' ska inte binda en adressmatch utan ägarbevis', async () => {
    const { mail, updates } = await simulate(handler, { links: [], subscriptions: [{ ...sub, metadata: {} }] });
    assert.equal(mail.length, 0);
    assert.equal(updates.length, 0);
  });
  test(handler + ' respekterar kontots befintliga bindning utan metadata', async () => {
    const { updates } = await simulate(handler, { subscriptions: [{ ...sub, metadata: {} }], known: [] });
    assert.equal(updates.length, 1);
    assert.equal(updates[0].p_user, user.id);
    assert.equal(updates[0].p_customer, customer.id);
  });
  test(handler + ' godtar rätt produkt med explicit ägare', async () => {
    const { updates } = await simulate(handler, { links: [] });
    assert.equal(updates.length, 1);
    assert.equal(updates[0].p_user, user.id);
  });
  test(handler + ' avvisar konflikt med lagrad ägare', async () => {
    const { updates } = await simulate(handler, { links: [{ ...binding, user_id: 'different' }] });
    assert.equal(updates.length, 0);
  });
}
test('Ingen uppdatering utan verifierad betalningshändelse', async () => {
  const { result, updates } = await simulate('stripe-webhook', { reject: true });
  assert.equal(updates.length, 0);
  assert.equal(result.status, 400);
});

test('Verifierad faktura för endast Plus kan öppnas av rätt ägare', async () => {
  const { portals } = await simulate('customer-portal', {
    invoices: [{ parent: { subscription_details: { subscription: sub.id } },
      lines: { data: [{ pricing: { price_details: { price } } }] } }],
  });
  assert.equal(portals.length, 1);
});

test('En fakturarad för annan produkt stoppar åtkomst', async () => {
  const { portals } = await simulate('customer-portal', {
    invoices: [{ parent: { subscription_details: { subscription: sub.id } },
      lines: { data: [{ pricing: { price_details: { price: 'other' } } }] } }],
  });
  assert.equal(portals.length, 0);
});

test('Ett enda verifierat kund-ID får inte dölja en bindning till en annan kund', async () => {
  const { portals } = await simulate('customer-portal', {
    subscriptions: [{ ...sub, customer: 'another' }],
  });
  assert.equal(portals.length, 0);
});
