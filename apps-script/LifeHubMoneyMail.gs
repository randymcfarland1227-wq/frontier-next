/**
 * Life Hub Money Mail — tells the Worker which bill, payment and debt emails just arrived, so the
 * Money Watch chat can act on them within minutes. Runs inside syncStarredMail (10-minute trigger +
 * Life Hub's ↻ Refresh). Same pattern as LifeHubPackages.gs.
 *
 * Sends only message id, thread id, sender, subject and time. Never the body.
 * Not limited to the inbox or a category: Randy's mail is auto-sorted, so these land everywhere.
 * Uses the Gmail access this project already has — no new setup.
 */

const LIFE_HUB_MONEY_MAIL_URL = 'https://frontier-work-room.randymcfarland1227.workers.dev/api/money-mail';

// Every email from these counts, whatever its subject ("Oops! Let's try that again" is a failed purchase).
const LHMM_SENDERS = [
  'klarna.com', 'affirm.com', 'afterpay.com', 'zip.co', 'paywithfour.com', 'joinroot.com', 'toyotafinancial.com',
  'toyota.com', 'concoracredit.com', 'myfortiva.com', 'capitalone.com', 'atlasfin.com', 'dave.com', 'moneylion.com',
  'tilt.com', 'meetcleo.com', 'spotify.com', 'nvidia.com', 'email.apple.com', 'verizon.com', 'verizonwireless.com',
  'chase.com', 'getflex.com',
];

// From anyone else, the subject has to say it is about money.
const LHMM_SUBJECT = /\bpayments?\b|\bpast[- ]due\b|\boverdue\b|\bfailed\b|\bdeclined\b|\breceipt\b|\bstatement\b|\brenew(s|al|ed|ing)?\b|\bcancell?(ed|ation)\b|\badvance\b|\bsettled\b|\brepa(y|id|yment)\b|\bautopay\b|\binvoice\b|\bbill\b|\bbalance\b|\b(is|amount) due\b/i;

const LHMM_QUERY = 'newer_than:2d -in:sent {from:(' + LHMM_SENDERS.join(' OR ') + ') ' +
  'subject:(payment OR payments OR "past due" OR overdue OR failed OR declined OR receipt OR statement OR renew OR renews OR ' +
  'renewal OR renewed OR cancelled OR canceled OR cancellation OR advance OR settled OR repaid OR repayment OR autopay OR ' +
  'invoice OR bill OR balance OR "is due" OR "amount due")}';

const LHMM_MAX_THREADS = 100;

/** "Root Team <support@joinroot.com>" → "joinroot.com" */
function lhmmDomain_(from) {
  const m = /@([a-z0-9.-]+)>?\s*$/i.exec(String(from || '').trim());
  return m ? m[1].toLowerCase() : '';
}

/** Is this one message worth waking Money Watch for? */
function lhmmWanted_(from, subject) {
  const dom = lhmmDomain_(from);
  const under = function (d) { return dom === d || dom.slice(-(d.length + 1)) === '.' + d; };
  // Xfinity Mobile is left alone on purpose (Randy 12-29). GitHub's "Run failed" is not a bill.
  if (under('xfinity.com') || under('comcast.net') || under('github.com')) return false;
  const s = String(subject || '');
  // Capital One sends several of these a day: a store purchase over the limit, not a bill. Only theirs:
  // "card declined" from a subscription IS a failed payment.
  if (under('capitalone.com') && /card declined|not enough credit/i.test(s)) return false;
  if (LHMM_SENDERS.some(under)) {
    // Sign-in notices from the same companies.
    return !/new (login|sign-?in)|authenticate your email|verify your email|(verification|security|one-time|login) (pass)?code/i.test(s);
  }
  return LHMM_SUBJECT.test(s);
}

/**
 * Money messages of the last 2 days in threads that changed since the last successful send.
 * seen = { threadId: time of its last message }. Unchanged threads are not opened, which keeps the
 * script well inside Gmail's daily read limit.
 */
function lhmmCollect_(seen) {
  const threads = GmailApp.search(LHMM_QUERY, 0, LHMM_MAX_THREADS);
  const cutoff = Date.now() - 2 * 864e5;
  const nextSeen = {};
  const messages = [];
  threads.forEach(function (t) {
    const id = t.getId();
    const last = t.getLastMessageDate().getTime();
    nextSeen[id] = last;
    if (seen[id] === last) return;
    t.getMessages().forEach(function (m) {
      if (m.isDraft() || m.getDate().getTime() < cutoff) return;
      const from = m.getFrom() || '';
      const subject = m.getSubject() || '';
      if (!lhmmWanted_(from, subject)) return;
      messages.push({ id: m.getId(), threadId: id, from: from.slice(0, 160), subject: subject.slice(0, 200), at: m.getDate().toISOString() });
    });
  });
  return { messages: messages, nextSeen: nextSeen, threads: threads.length };
}

/** Pushes new money emails; returns a short note for the sync log. */
function lhPushMoneyMail_(key) {
  const props = PropertiesService.getScriptProperties();
  let seen = {};
  try { seen = JSON.parse(props.getProperty('LHMM_SEEN') || '{}') || {}; } catch (e) { seen = {}; }
  const found = lhmmCollect_(seen);
  const remember = function () {
    const next = JSON.stringify(found.nextSeen);
    if (next !== props.getProperty('LHMM_SEEN')) props.setProperty('LHMM_SEEN', next);
  };
  if (!found.messages.length) {
    remember();
    return 'money mail: nothing new (' + found.threads + ' threads)';
  }
  const res = UrlFetchApp.fetch(LIFE_HUB_MONEY_MAIL_URL, {
    method: 'post',
    contentType: 'application/json',
    headers: { 'X-Mail-Key': key },
    payload: JSON.stringify({ messages: found.messages }),
    muteHttpExceptions: true,
  });
  let reply = {};
  try { reply = JSON.parse(res.getContentText()); } catch (e) { reply = {}; }
  // Only remembered once the Worker has them, so a failed send is retried on the next run.
  const ok = res.getResponseCode() === 200 && reply.ok === true;
  if (ok) remember();
  return 'money mail HTTP ' + res.getResponseCode() + ' · ' + found.messages.length + ' sent · ' + (ok ? reply.added : 'will retry');
}

/** Run by hand in the editor to see what would be sent (nothing is sent). */
function testLifeHubMoneyMail() {
  const found = lhmmCollect_({});
  Logger.log(found.threads + ' threads, ' + found.messages.length + ' money messages');
  found.messages.forEach(function (m) { Logger.log(m.at + ' · ' + m.from + ' · ' + m.subject); });
}
