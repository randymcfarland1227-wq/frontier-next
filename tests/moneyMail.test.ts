import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import vm from 'node:vm';
import { cleanMoneyMail, mergeMoneyMail, recentMoneyMail } from '../lib/moneyMail';

const NOW = new Date('2026-12-31T12:00:00Z');
const row = (id: string, at: string, more = {}) => ({ id, threadId: id, from: 'Biller <a@klarna.com>', subject: 'Payment', at, ...more });

test('a new money email is added once; sending it again changes nothing, so no write', () => {
  const one = mergeMoneyMail([], [row('1a2c93114de3df04', '2026-12-30T23:02:46Z')], NOW);
  assert.equal(one.added, 1);
  const again = mergeMoneyMail(one.list, [row('1a2c93114de3df04', '2026-12-30T23:02:46Z')], NOW);
  assert.equal(again.added, 0);
  assert.equal(again.list.length, 1);
});

test('kept 7 days, oldest first; an older email is neither stored nor counted', () => {
  const { list, added } = mergeMoneyMail([], [row('aaaaaaaa1', '2026-12-31T01:00:00Z'), row('aaaaaaaa2', '2026-12-25T01:00:00Z'), row('aaaaaaaa3', '2026-12-20T01:00:00Z')], NOW);
  assert.equal(added, 2);
  assert.deepEqual(list.map(m => m.id), ['aaaaaaaa2', 'aaaaaaaa1']);
  assert.deepEqual(recentMoneyMail(list, new Date('2027-01-02T12:00:00Z')).map(m => m.id), ['aaaaaaaa1']);
});

test('only headers are kept: a body or a bad id never gets in', () => {
  const m = cleanMoneyMail(row('1a2c93114de3df04', '2026-12-30T23:02:46Z', { body: 'secret', subject: 'x'.repeat(900) }))!;
  assert.deepEqual(Object.keys(m).sort(), ['at', 'from', 'id', 'subject', 'threadId']);
  assert.equal(m.subject.length, 200);
  for (const bad of [null, {}, row('<script>', '2026-12-30T00:00:00Z'), row('1a2c93114de3df04', 'soon')]) assert.equal(cleanMoneyMail(bad), null);
});

// The Apps Script itself, run with stand-ins for Google's services.
type Mail = { id: string; from: string; subject: string; at: string };
function script(mails: Mail[]) {
  const props: Record<string, string> = {};
  const net = { posts: [] as Mail[][], status: 200, opened: 0, query: '' };
  const ctx = vm.createContext({
    Date: class extends Date { constructor(...a: []) { super(...(a.length ? a : [NOW.getTime()] as unknown as [])); } static now() { return NOW.getTime(); } },
    GmailApp: { search: (q: string) => { net.query = q; return mails.map(m => ({
      getId: () => m.id, getLastMessageDate: () => new Date(m.at),
      getMessages: () => { net.opened++; return [{ getId: () => m.id, getDate: () => new Date(m.at), getFrom: () => m.from, getSubject: () => m.subject, isDraft: () => false }]; },
    })); } },
    PropertiesService: { getScriptProperties: () => ({ getProperty: (k: string) => props[k] ?? null, setProperty: (k: string, v: string) => { props[k] = v; } }) },
    UrlFetchApp: { fetch: (_: string, o: { payload: string }) => {
      const rows = JSON.parse(o.payload).messages; net.posts.push(rows);
      return { getResponseCode: () => net.status, getContentText: () => JSON.stringify({ ok: net.status === 200, added: rows.length }) };
    } },
  });
  vm.runInContext(readFileSync('apps-script/LifeHubMoneyMail.gs', 'utf8'), ctx);
  return { net, run: () => vm.runInContext("lhPushMoneyMail_('k')", ctx) as string, wanted: (from: string, subject: string) => vm.runInContext(`lhmmWanted_(${JSON.stringify(from)}, ${JSON.stringify(subject)})`, ctx) as boolean };
}

test('which emails count', () => {
  const { wanted } = script([]);
  const yes: [string, string][] = [
    ['Dave <dave@mail.dave.com>', 'You’re settled up. Nice.'],
    ['Atlas <hello@mail.atlasfin.com>', 'Your statement balance is due in 7 days'],
    ['Root Team <support@joinroot.com>', "Action Needed: There's an issue with your payment"],
    ['Root Team <support@joinroot.com>', 'Action Needed: Make your payment by January 5, 2027'],
    ['tfs.svcing@toyota.com', 'Your Toyota Financial Services Document is Ready [Do Not Reply]'],
    ['Zip <hello@us-edm.zip.co>', "Oops! Let's try that again"],
    ['Spotify <no-reply@spotify.com>', 'Your card was declined'],
    ['Capital One <capitalone@notification.capitalone.com>', 'Your payment is due soon'],
    ['Someone New <billing@newservice.com>', 'Your subscription renews tomorrow'],
    ['Someone New <billing@newservice.com>', 'Payment failed'],
  ];
  const no: [string, string][] = [
    ['Capital One <capitalone@notification.capitalone.com>', 'Card declined: Not enough credit'],
    ['Xfinity Mobile <x@mobile.xfinity.com>', 'Your bill is ready'],
    ['Spotify <no-reply@spotify.com>', 'New login to Spotify'],
    ['NVIDIA Accounts <account@nvidia.com>', 'Authenticate Your Email Address'],
    ['GitHub <notifications@github.com>', 'Run failed: Deploy'],
    ['Friend <a@example.com>', 'Dinner on Friday?'],
    ['Fake <a@notdave.com>', 'Hello'],
  ];
  for (const [f, s] of yes) assert.equal(wanted(f, s), true, `${f} ${s}`);
  for (const [f, s] of no) assert.equal(wanted(f, s), false, `${f} ${s}`);
});

test('the script sends an email once, skips the send when nothing is new, and retries a failed send', () => {
  const mails: Mail[] = [
    { id: '1a2c93114de3df04', from: 'Dave <dave@mail.dave.com>', subject: 'You’re settled up. Nice.', at: '2026-12-30T23:02:46.000Z' },
    { id: '1a2cb055b3ff5df4', from: 'Spotify <no-reply@spotify.com>', subject: 'New login to Spotify', at: '2026-12-31T07:34:15.000Z' },
  ];
  const s = script(mails);
  s.net.status = 500;
  assert.match(s.run(), /HTTP 500 .*will retry/);
  s.net.status = 200;
  s.run();
  assert.equal(s.net.posts.length, 2);
  assert.deepEqual(s.net.posts[1].map(m => m.id), ['1a2c93114de3df04']);
  assert.deepEqual(Object.keys(s.net.posts[1][0]).sort(), ['at', 'from', 'id', 'subject', 'threadId']);
  const opened = s.net.opened;
  assert.match(s.run(), /nothing new/);
  assert.equal(s.net.posts.length, 2);
  assert.equal(s.net.opened, opened, 'threads that did not change are not opened again');
  assert.doesNotMatch(s.net.query, /in:inbox|category:|is:starred/);
});
