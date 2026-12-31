import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import vm from 'node:vm';
import { normTracking, statusMovesForward } from '../lib/packageStatus';

// LifeHubPackages.gs itself, run with stand-ins for Google's services and for the Worker's store.
const NOW = Date.parse('2026-12-31T12:00:00Z');
const day = (n: number) => new Date(NOW - n * 864e5).toISOString();
type Msg = { at: string; subject: string; body?: string; from?: string; html?: string };
type Thread = { id: string; msgs: Msg[] };
type Update = Record<string, string | undefined>;

function script(threads: Thread[]) {
  const props: Record<string, string> = {};
  const net = { threads, posts: [] as Update[][], status: 200, opened: [] as string[], broken: new Set<string>(), error: 'Gmail read failed', store: {} as Record<string, Update> };
  const read = (id: string, v: string) => { if (net.broken.has(id)) throw new Error(net.error); return v; };
  const lastAt = (t: Thread) => Math.max(...t.msgs.map(m => Date.parse(m.at)));
  const ctx = vm.createContext({
    Date: class extends Date { constructor(...a: []) { super(...(a.length ? a : [NOW] as unknown as [])); } static now() { return NOW; } },
    GmailApp: { search: (_: string, from: number, max: number) => [...net.threads].sort((a, b) => lastAt(b) - lastAt(a)).slice(from, from + max).map(t => ({
      getId: () => t.id, getLastMessageDate: () => new Date(lastAt(t)),
      getMessages: () => { net.opened.push(t.id); return t.msgs.map(m => ({
        getDate: () => new Date(m.at), getSubject: () => m.subject, getFrom: () => m.from || 'Store <a@shop.app>',
        getPlainBody: () => read(t.id, m.body || ''), getBody: () => read(t.id, m.html || ''),
      })); },
    })) },
    Utilities: { formatDate: (d: Date) => d.toISOString().slice(0, 10) },
    Session: { getScriptTimeZone: () => 'UTC' },
    PropertiesService: { getScriptProperties: () => ({ getProperty: (k: string) => props[k] ?? null, setProperty: (k: string, v: string) => { assert.ok(v.length < 9000, `${k} is ${v.length}`); props[k] = v; } }) },
    UrlFetchApp: { fetch: (_: string, o: { payload: string }) => {
      const rows = JSON.parse(o.payload).updates as Update[]; net.posts.push(rows);
      let stored = 0;
      // Same merge as handlePackagesMail in worker/index.ts.
      if (net.status === 200) for (const r of rows.slice(0, 100)) {
        const u: Update = { tracking: normTracking(r.tracking) || undefined, order: r.order, carrier: r.carrier, status: r.status, eta: r.eta, last: r.last, eventAt: r.eventAt, subject: r.subject };
        const k = u.tracking || `order:${u.order}`; const prev = net.store[k];
        if (prev?.status && u.status && !statusMovesForward(prev.status, u.status)) continue;
        net.store[k] = Object.fromEntries(Object.entries({ ...prev, ...u, eta: u.eta || prev?.eta }).filter(([, v]) => v)); stored++;
      }
      return { getResponseCode: () => net.status, getContentText: () => JSON.stringify({ ok: net.status === 200, stored }) };
    } },
  });
  vm.runInContext(readFileSync('apps-script/LifeHubPackages.gs', 'utf8'), ctx);
  return { net, props, run: () => { net.opened = []; return vm.runInContext("lhPushPackages_('k')", ctx) as string; } };
}

const UPS = '1Z999AA10123456784';
const USPS = '9400111899223344556677';
const store = { id: 'store', msgs: [{ at: day(5), subject: 'Your order has shipped', body: `Order #ABC-12345. Tracking ${UPS} estimated delivery January 3` }] };
const carrier = { id: 'carrier', msgs: [{ at: day(3), subject: 'Your package is on the way', body: `Tracking ${UPS}`, from: 'UPS <a@ups.com>' }] };
const arrived = { id: 'arrived', msgs: [{ at: day(1), subject: 'Your package was delivered', body: `Tracking ${UPS}`, from: 'UPS <a@ups.com>' }] };
const digest = { id: 'digest', msgs: [{ at: day(2), subject: 'Your Daily Digest', from: 'USPS <a@informeddelivery.usps.com>', html: `<b>PACKAGES View Dashboard</b> Expected 1-2 Days ${USPS} Estimated Delivery on: Friday, January 1` }] };
const noise = { id: 'noise', msgs: [{ at: day(4), subject: 'Delivery news', body: 'Nothing to track here' }] };

test('unchanged threads are not opened again, including ones with no package in them', () => {
  const s = script([store, noise, digest]);
  assert.match(s.run(), /HTTP 200/);
  assert.equal(s.net.opened.length, 3);
  assert.match(s.run(), /nothing new/);
  assert.deepEqual(s.net.opened, []);
  assert.equal(s.net.posts.length, 1);
  s.net.threads = [{ ...noise, msgs: [...noise.msgs, { at: day(0), subject: 'Out for delivery', body: `Tracking ${UPS}` }] }, store, digest];
  s.run();
  assert.deepEqual(s.net.opened, ['noise']);
  assert.equal(s.net.store[UPS].status, 'out');
});

test('two emails for one package in different runs end the same as reading them all at once', () => {
  const all = [store, noise, carrier, digest, arrived];
  for (let upTo = 2; upTo <= all.length; upTo++) {
    const once = script(all.slice(0, upTo)); once.run();
    const steps = script([]);
    for (let i = 1; i <= upTo; i++) { steps.net.threads = all.slice(0, i); steps.run(); }
    assert.deepEqual(steps.net.store, once.net.store);
  }
  const s = script(all); s.run();
  assert.deepEqual([s.net.store[UPS].status, s.net.store[UPS].order, s.net.store[USPS].eta], ['delivered', 'ABC-12345', '2027-01-01']);
});

test('an old email re-read because its thread changed does not undo a later one', () => {
  const early = { id: 'early', msgs: [{ at: day(6), subject: 'In transit', body: `Tracking ${UPS} arriving January 9` }] };
  const late = { id: 'late', msgs: [{ at: day(3), subject: 'In transit', body: `Tracking ${UPS} arriving January 2` }] };
  const s = script([early, late]); s.run();
  assert.equal(s.net.store[UPS].eta, '2027-01-02');
  s.net.threads = [{ ...early, msgs: [...early.msgs, { at: day(0), subject: 'Thanks', body: 'No number' }] }, late];
  assert.match(s.run(), /nothing new/);
  assert.equal(s.net.store[UPS].eta, '2027-01-02');
});

test('a failed read is retried, for plain emails and digests, while the others still go through', () => {
  for (const bad of [arrived, digest]) {
    const s = script([store, arrived, digest]);
    s.net.broken.add(bad.id);
    assert.match(s.run(), /1 unreadable, will retry/);
    assert.equal(s.net.posts.length, 1);
    s.net.broken.clear();
    s.run();
    assert.deepEqual(s.net.opened, [bad.id]);
    const once = script([store, arrived, digest]); once.run();
    assert.deepEqual(s.net.store, once.net.store);
  }
});

test('the daily limit stops the run at once and keeps what was read before it', () => {
  const s = script([store, noise, carrier, arrived]);
  s.net.error = 'Service invoked too many times for one day: gmail.';
  s.net.broken.add('noise');
  assert.match(s.run(), /daily limit/);
  assert.deepEqual(s.net.opened, ['store', 'noise']);
  s.net.broken.clear();
  s.run();
  assert.deepEqual(s.net.opened, ['noise', 'carrier', 'arrived']);
  assert.equal(s.net.store[UPS].status, 'delivered');
});

test('a failed send is retried, without reopening threads that held nothing', () => {
  const s = script([store, noise]);
  s.net.status = 500;
  assert.match(s.run(), /HTTP 500 .*will retry/);
  s.net.status = 200;
  s.run();
  assert.deepEqual(s.net.opened, ['store']);
  assert.equal(s.net.store[UPS].status, 'shipped');
  s.run();
  assert.deepEqual(s.net.opened, []);
});

test('a backlog is read in steps, oldest first, and both saved lists stay small', () => {
  const many = Array.from({ length: 60 }, (_, i) => ({ id: `1a2c93114de3${String(i).padStart(4, '0')}`, msgs: [0, 1].map(j => (
    { at: new Date(NOW - (i * 2 + j + 1) * 3600e3).toISOString(), subject: 'Your order has shipped', body: `Order #ORDER-NUMBER-${i}-${j} tracking 94001118992233445${String(i * 2 + j).padStart(5, '0')}` })) }));
  const s = script(many);
  assert.match(s.run(), /30 left for the next run/);
  assert.equal(s.net.opened[0], many[59].id);
  assert.doesNotMatch(s.run(), /left for/);
  s.run();
  assert.deepEqual(s.net.opened, []);
  assert.equal(Object.keys(s.net.store).length, 120);
  assert.equal(Object.keys(JSON.parse(s.props.LHP_SENT)).length, 100);
});
