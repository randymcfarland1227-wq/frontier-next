/**
 * Life Hub Packages — reads carrier / store shipping email and sends tracking status to Life Hub
 * (Dashboard › Packages). Runs inside syncStarredMail (10-minute trigger + Life Hub's ↻ Refresh).
 *
 * The Worker (/api/packages/mail) keeps these findings and folds them into the package whose tracking
 * number (or order number) matches; status only moves forward. Unmatched ones wait for the daily routine.
 * Uses the Gmail access this project already has — no new setup.
 */

const LIFE_HUB_PACKAGES_URL = 'https://frontier-work-room.randymcfarland1227.workers.dev/api/packages/mail';

const LHP_QUERY = [
  'newer_than:21d -category:promotions -in:sent',
  // Mail forwarded from the second Gmail (Vinted etc.) lands under this label; the parser keeps only
  // messages with a tracking number or an order number + status, so the whole label is safe to read.
  '{label:forwarded-from-00-gmail',
  'from:(ups.com OR fedex.com OR usps.com OR informeddelivery.usps.com OR speedx.io OR heymistr.com OR calvinklein.com OR shop.app OR amazon.com OR vinted.com)',
  'subject:(shipped OR delivered OR "out for delivery" OR "on its way" OR "on the way" OR tracking OR shipment OR "ship notification" OR "delivery" OR "ready for pickup")}',
  '-subject:("made the sale" OR "shipping label" OR "new home" OR "label is ready")',
].join(' ');

// Checked in this order; the first that matches wins. Subject is checked before the body text.
const LHP_STATUS = [
  ['delivered', /\b(has been|was|been|package|is) delivered\b|\bdelivered[:!]|^delivered\b|delivery (is )?complete|package delivered/i],
  ['out', /out for delivery/i],
  ['pickup', /ready for pick ?up|available for pick ?up/i],
  ['problem', /\bexception\b|unable to deliver|delivery attempt(ed)?\b|return(ed)? to sender|delivery (is )?delayed|package (is )?delayed/i],
  ['transit', /in transit|on (its|the) way|arriving|departed|arrived at|coming to you|package coming|inbound package/i],
  ['ordered', /thanks for your order|order (is )?(confirmed|received)|currently processing|received your order|order confirmation/i],
  ['shipped', /\bshipped\b|ship notification|shipping confirmation|label created|has shipped|shipment/i],
];

const LHP_MONTHS = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 };

// One run opens at most this many threads; the rest wait for the next run (10 minutes later).
const LHP_MAX_OPEN = 30;
const LHP_MAX_SENT = 100;

function lhpProp_(props, name) {
  try { return JSON.parse(props.getProperty(name) || '{}') || {}; } catch (e) { return {}; }
}

/**
 * Pushes packages found in mail that changed since the last run; returns a short note for the sync log.
 * Two small lists in Script properties keep the script inside Gmail's daily read limit:
 *   LHP_SEEN = { threadId: time of its last message }: finished threads, not opened again until they change.
 *     A thread that could not be read, or whose findings the Worker did not accept, is left out and retried.
 *   LHP_SENT = { tracking or "order:<n>": [status rank, email time, order number] }: what the Worker already has.
 */
function lhPushPackages_(key) {
  const props = PropertiesService.getScriptProperties();
  const seen = lhpProp_(props, 'LHP_SEEN');
  const sent = lhpProp_(props, 'LHP_SENT');
  const cutoff = Date.now() - 21 * 864e5;
  const next = {};
  const changed = [];
  GmailApp.search(LHP_QUERY, 0, 60).forEach(function (t) {
    const id = t.getId();
    const last = t.getLastMessageDate().getTime();
    if (seen[id] === last) next[id] = last;
    else changed.push({ id: id, last: last, thread: t });
  });
  // Oldest first, so a backlog reaches the Worker in the order it happened.
  changed.sort(function (a, b) { return a.last - b.last; });

  const found = []; // { at, threadId, u }
  const read = [];
  let emails = 0;
  let failed = 0;
  let limit = false;
  changed.slice(0, LHP_MAX_OPEN).forEach(function (c) {
    if (limit) return;
    let ok = true;
    const failure = function (e) {
      ok = false;
      if (/too many times/i.test(String(e))) limit = true; // daily limit: every other read would fail too
    };
    try {
      c.thread.getMessages().forEach(function (m) {
        if (limit) return;
        try {
          const at = m.getDate().getTime();
          if (at < cutoff) return;
          lhpParseMessage_(m).forEach(function (u) { found.push({ at: at, threadId: c.id, u: u }); });
          emails++;
        } catch (e) { failure(e); }
      });
    } catch (e) { failure(e); }
    if (ok) read.push(c); else failed++;
  });
  found.sort(function (a, b) { return a.at - b.at; });

  const best = {}; // tracking or "order:<n>" → { u, at }
  const sending = {}; // threads whose findings are in this send
  found.forEach(function (f) {
    const k = f.u.tracking || 'order:' + f.u.order;
    const had = sent[k];
    // The Worker has this one, or a later one that is at least as far along.
    if (had && f.at <= had[1] && lhpRank_(f.u.status) <= had[0]) return;
    sending[f.threadId] = true;
    const cur = best[k];
    // Later mail wins unless it would move the status backward.
    if (!cur || lhpRank_(f.u.status) >= lhpRank_(cur.u.status)) {
      best[k] = { at: f.at, u: Object.assign({}, cur ? cur.u : {}, f.u, { eta: f.u.eta || (cur && cur.u.eta) }) };
    }
  });
  const keys = Object.keys(best);
  const updates = keys.map(function (k) {
    // The Worker drops a stored order number when a later update has none, so send it along again.
    const order = best[k].u.order || (sent[k] && sent[k][2]);
    return order ? Object.assign({}, best[k].u, { order: order }) : best[k].u;
  });

  let code = 0;
  let stored = 0;
  let ok = true;
  for (let i = 0; ok && i < updates.length; i += 100) { // the Worker takes 100 at a time
    const res = UrlFetchApp.fetch(LIFE_HUB_PACKAGES_URL, {
      method: 'post',
      contentType: 'application/json',
      headers: { 'X-Mail-Key': key },
      payload: JSON.stringify({ updates: updates.slice(i, i + 100) }),
      muteHttpExceptions: true,
    });
    let reply = {};
    try { reply = JSON.parse(res.getContentText()) || {}; } catch (e) { reply = {}; }
    code = res.getResponseCode();
    ok = code === 200 && reply.ok === true;
    stored += reply.stored || 0;
  }

  // LHP_SENT is saved first: if the second save fails, the threads are only read once more.
  if (ok && keys.length) {
    keys.forEach(function (k, i) {
      const rank = lhpRank_(updates[i].status);
      const had = sent[k];
      if (!had || rank >= had[0]) sent[k] = [rank, best[k].at].concat(updates[i].order ? [updates[i].order] : []);
    });
    const keep = {};
    Object.keys(sent).filter(function (k) { return sent[k][1] >= cutoff; })
      .sort(function (a, b) { return sent[b][1] - sent[a][1]; }).slice(0, LHP_MAX_SENT)
      .forEach(function (k) { keep[k] = sent[k]; });
    props.setProperty('LHP_SENT', JSON.stringify(keep));
  }
  read.forEach(function (c) { if (ok || !sending[c.id]) next[c.id] = c.last; });
  const nextSeen = JSON.stringify(next);
  if (nextSeen !== props.getProperty('LHP_SEEN')) props.setProperty('LHP_SEEN', nextSeen);

  const waiting = changed.length - read.length - failed;
  const tail = ' (' + changed.length + ' changed threads, ' + emails + ' emails read' +
    (failed ? ', ' + failed + ' unreadable, will retry' : '') + (waiting ? ', ' + waiting + ' left for the next run' : '') +
    (limit ? ', Gmail daily limit reached' : '') + ')';
  if (!updates.length) return 'packages: nothing new' + tail;
  return 'packages HTTP ' + code + ' · ' + updates.length + ' found · ' + (ok ? stored + ' sent' : 'will retry') + ' [' +
    updates.map(function (u) { return (u.tracking || 'order ' + u.order) + ' ' + u.status; }).join(', ') + ']' + tail;
}

function lhpRank_(s) {
  return { ordered: 0, tosend: 0, shipped: 1, transit: 2, problem: 2, out: 3, pickup: 3, delivered: 4 }[s] || 0;
}

/**
 * Every tracking number (and order number) in one message, with status / ETA read around it.
 * A Gmail read error is thrown, never treated as an empty email: the caller retries that thread.
 */
function lhpParseMessage_(m) {
  const subject = m.getSubject() || '';
  const from = (m.getFrom() || '').toLowerCase();
  if (/informeddelivery/.test(from) || /^your daily digest/i.test(subject)) return lhpParseDigest_(m);
  let body = m.getPlainBody() || '';
  body = body.replace(/<[^>]+>/g, ' ').replace(/[ \t ͏‌]+/g, ' ');
  if (body.length > 60000) body = body.slice(0, 60000);
  const text = subject + '\n' + body;
  const eventAt = m.getDate().toISOString();
  const subjStatus = lhpStatus_(subject);
  const out = [];
  const seen = {};

  lhpFindTracking_(text, from).forEach(function (hit) {
    if (seen[hit.tracking]) return;
    seen[hit.tracking] = true;
    const win = text.slice(Math.max(0, hit.index - 400), hit.index + 400);
    const status = subjStatus || lhpStatus_(win) || 'shipped';
    out.push(lhpClean_({
      tracking: hit.tracking,
      carrier: hit.carrier,
      status: status,
      eta: status === 'delivered' ? eventAt.slice(0, 10) : lhpEta_(win) || lhpEta_(subject + '\n' + body.slice(0, 3000)),
      last: subject.slice(0, 140),
      eventAt: eventAt,
      subject: subject.slice(0, 140),
      order: lhpOrder_(text),
    }));
  });

  // Store mail with an order number but no tracking yet (e.g. "Your order has shipped").
  if (!out.length) {
    const order = lhpOrder_(text);
    const st = subjStatus || lhpStatus_(body.slice(0, 3000));
    if (order && st) {
      out.push(lhpClean_({ order: order, status: st, eta: lhpEta_(text.slice(0, 4000)), last: subject.slice(0, 140), eventAt: eventAt, subject: subject.slice(0, 140) }));
    }
  }
  return out;
}

function lhpClean_(o) {
  Object.keys(o).forEach(function (k) { if (o[k] === undefined || o[k] === '') delete o[k]; });
  return o;
}

function lhpStatus_(s) {
  for (let i = 0; i < LHP_STATUS.length; i++) if (LHP_STATUS[i][1].test(s)) return LHP_STATUS[i][0];
  return '';
}

function lhpFindTracking_(text, from) {
  const hits = [];
  const add = function (re, carrier, check) {
    let m;
    re.lastIndex = 0;
    while ((m = re.exec(text))) {
      const n = m[0].replace(/\s/g, '').toUpperCase();
      if (!check || check(n, m.index)) hits.push({ tracking: n, carrier: carrier, index: m.index });
    }
  };
  // UPS: 1Z + 16, sometimes shown in groups.
  add(/\b1Z(?: ?[0-9A-Z]){16}\b/gi, 'UPS');
  // USPS: 22 digits starting 92–95 (also 26-digit 92/93 forms), often spaced in fours.
  add(/\b9[2-5]\d{2}(?: ?\d{4}){4} ?\d{2}(?: ?\d{4})?\b/g, 'USPS', function (n) { return n.length === 22 || n.length === 26; });
  // SpeedX (Vinted / Temu labels).
  add(/\bSPX[A-Z]{0,6}\d{10,16}\b/gi, 'SpeedX');
  // FedEx: 12 / 15 / 20 digits, only when FedEx is named nearby.
  if (/fedex/i.test(text) || from.indexOf('fedex') >= 0) {
    add(/\b(\d{20}|\d{15}|\d{12})\b/g, 'FedEx', function (n, i) {
      if (/^9[2-5]/.test(n) && n.length === 20) return false;
      return /fedex|tracking/i.test(text.slice(Math.max(0, i - 120), i + 40));
    });
  }
  return hits;
}

/**
 * USPS Informed Delivery daily digest. Its tracking numbers and "Estimated Delivery on" dates are only in
 * the HTML body, grouped under section headings: Expected Today / Expected 1-2 Days / Awaiting From Sender
 * / Outbound. Each package's ETA is read from the text after its own number (never a neighbour's).
 */
function lhpParseDigest_(m) {
  const html = m.getBody() || '';
  const text = html.replace(/<style[\s\S]*?<\/style>/gi, ' ').replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;|&#160;/g, ' ').replace(/\s+/g, ' ');
  const start = text.search(/PACKAGES\s+View Dashboard/i);
  if (start < 0) return [];
  const pk = text.slice(start);
  const eventAt = m.getDate().toISOString();
  const today = Utilities.formatDate(m.getDate(), Session.getScriptTimeZone(), 'yyyy-MM-dd');
  const heads = [];
  const hre = /(Expected Today|Expected 1-2 Days|Awaiting From Sender|Outbound)/gi;
  let h;
  while ((h = hre.exec(pk))) heads.push({ at: h.index, name: h[1].toLowerCase() });
  const nums = [];
  const nre = /\b(9[2-5]\d{20}(?:\d{4})?|1Z[0-9A-Z]{16})\b/g;
  let n;
  while ((n = nre.exec(pk))) {
    if (nums.length && nums[nums.length - 1].tracking === n[1]) continue; // number is printed twice
    nums.push({ tracking: n[1], at: n.index });
  }
  const out = [];
  const seen = {};
  nums.forEach(function (x, i) {
    if (seen[x.tracking]) return;
    seen[x.tracking] = true;
    let sec = '';
    heads.forEach(function (hd) { if (hd.at < x.at) sec = hd.name; });
    if (!sec || sec === 'outbound') return;
    const nextAt = i + 1 < nums.length ? nums[i + 1].at : pk.length;
    const own = pk.slice(x.at, Math.min(nextAt, x.at + 300));
    const em = /Estimated Delivery on:?\s*([A-Za-z]+,?\s+[A-Za-z]{3,9}\.?\s+\d{1,2})/i.exec(own);
    let eta = em ? lhpDate_(em[1]) : undefined;
    if (!eta && sec === 'expected today') eta = today;
    const status = sec === 'awaiting from sender' ? 'shipped' : 'transit';
    out.push(lhpClean_({
      tracking: x.tracking,
      carrier: /^1Z/.test(x.tracking) ? 'UPS' : 'USPS',
      status: status,
      eta: eta,
      last: sec === 'awaiting from sender' ? 'Label created · waiting for USPS pickup (Informed Delivery)'
        : 'In transit' + (eta ? ' · est. ' + eta : '') + ' (Informed Delivery)',
      eventAt: eventAt,
      subject: (m.getSubject() || '').slice(0, 140),
    }));
  });
  return out;
}

function lhpOrder_(text) {
  const m = /order\s*(?:#|number|no\.?)\s*:?\s*#?\s*([A-Z0-9][A-Z0-9-]{4,24})/i.exec(text);
  return m ? m[1] : undefined;
}

/** First delivery-ish date in the text → YYYY-MM-DD. */
function lhpEta_(s) {
  if (!s) return undefined;
  const near = /(estimated|expected|scheduled|arriv|deliver(y|ed)? (by|on|date)|delivery date|get it by|by)[^\n]{0,60}/gi;
  let m;
  while ((m = near.exec(s))) {
    const d = lhpDate_(m[0]);
    if (d) return d;
  }
  return undefined;
}

function lhpDate_(s) {
  const now = new Date();
  let y, mo, d;
  let m = /\b(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?\b/.exec(s);
  if (m) {
    mo = +m[1]; d = +m[2]; y = m[3] ? (+m[3] < 100 ? 2000 + +m[3] : +m[3]) : 0;
  } else {
    m = /\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?\s+(\d{1,2})(?:st|nd|rd|th)?(?:,?\s+(\d{4}))?/i.exec(s) ||
      /\b(\d{1,2})\s+(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*(?:\s+(\d{4}))?/i.exec(s);
    if (!m) return undefined;
    if (/^\d/.test(m[1])) { d = +m[1]; mo = LHP_MONTHS[m[2].slice(0, 3).toLowerCase()]; }
    else { mo = LHP_MONTHS[m[1].slice(0, 3).toLowerCase()]; d = +m[2]; }
    y = m[3] ? +m[3] : 0;
  }
  if (!mo || mo > 12 || !d || d > 31) return undefined;
  if (!y) {
    y = now.getFullYear();
    if (mo < now.getMonth() + 1 - 6) y++; // "Jan 3" seen in December
  }
  return y + '-' + ('0' + mo).slice(-2) + '-' + ('0' + d).slice(-2);
}

/** Run by hand in the editor to see what the parser finds (nothing is sent). */
function testLifeHubPackages() {
  const threads = GmailApp.search(LHP_QUERY, 0, 60);
  threads.forEach(function (t) {
    t.getMessages().forEach(function (m) {
      const u = lhpParseMessage_(m);
      if (u.length) Logger.log(m.getSubject() + ' → ' + JSON.stringify(u));
    });
  });
}
