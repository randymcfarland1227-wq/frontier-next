/**
 * Run agent (Randy, Dec 23): the two repeating money checks that Claude does for him, the credit card update
 * and the pay later check, get a "Run agent" button in their task pop-out.
 *
 * Life Hub can't start a Claude run by itself (that would need an Anthropic API key in the Worker), so the
 * button opens a new Claude chat with the instructions filled in, and copies them too, for Claude Duet.
 *
 * The results come back without a merge or a deploy, two ways:
 *  1. The run adds rows to the "Agent results" tab of the money sheet. The money sync already ships that sheet's
 *     tabs to Life Hub every 10 minutes (apps-script/LifeHubMoney.gs, LH_MONEY.TABS), so the rows show up here.
 *  2. Fallback: the chat ends with a "LIFE HUB RESULTS" block that can be pasted into the pop-out.
 * Either way the rows are tied to that one occurrence's task id (self-rep-card-verify-2026-12-22).
 *
 * Saved per occurrence in cloud moneyMeta `agent:<occurrence id>` → { agentRun }.
 *
 * Each run is also copied into Money › Summary › Fetching Refresh (Randy, Dec 23) as its own entry, with a fixed
 * id per run (`refresh:agent-<task id>-<hash of Ran>`), so every device makes the same one and a run is never
 * copied twice, even after it's removed from the log.
 */
import type { MoneySnapshot } from './money';
import type { RefreshEntry, RefreshRow, RefreshStatus, RefreshStep } from './refreshLog';

export const AGENT_TAB = 'Agent results';
export const AGENT_HEADER = ['Task', 'Ran', 'Account', 'Balance', 'Limit', 'Next payment', 'Due', 'Status', 'Next step'];
const MONEY_SHEET_ID = '19rw8MAYTZ70Qy2GFAi0DaCGdsp7hQc67l8nkvw17jQk';

export type AgentKind = 'card-verify' | 'paylater-verify';

export type AgentRow = {
  account: string;
  balance?: string;
  limit?: string;
  next?: string;
  due?: string;
  status?: string;
  step?: string;
};

export type AgentResult = { ran: string; rows: AgentRow[]; summary?: string; via: 'sheet' | 'paste' };

/** moneyMeta `agent:<id>` → when Run agent was pressed, and a pasted result (sheet results are read live). */
export type AgentRunMeta = { started?: string; pasted?: AgentResult };

const AGENTS: Record<AgentKind, { name: string; what: string; fields: string; accounts: string }> = {
  'card-verify': {
    name: 'Credit card update / next payment amount check',
    what: 'each credit card',
    fields: 'current balance, credit limit, next payment amount, due date, and status (paid, due, overdue or late fee)',
    accounts: 'Cap 1 Savor, Cap 1 Sec •5709, Cap 1 Q •1113, Cap 1 V •0020, Destiny •2335, Indigo, Milestone, Concora MC •3821',
  },
  'paylater-verify': {
    name: 'Pay later date / amount check',
    what: 'each pay later plan',
    fields: 'current balance, next payment amount, due date, and status (paid, due, overdue or late fee)',
    accounts: 'every plan in Zip, Afterpay, Klarna, Affirm and any other pay later app I use',
  },
};

/** The occurrence this task key is, when it's one of the agent checks (not the by-hand First Premier + Atlas one). */
export function agentTaskOf(itemKey: string): { kind: AgentKind; id: string; day: string } | null {
  const m = /(self-rep-(card-verify|paylater-verify)-(\d{4}-\d{2}-\d{2}))$/.exec(itemKey);
  return m ? { kind: m[2] as AgentKind, id: m[1], day: m[3] } : null;
}

const dayLabel = (day: string) => {
  const [y, m, d] = day.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
};

/** The instructions the run gets. `accounts` = this occurrence's subtask names, when it has them. */
export function agentPrompt(kind: AgentKind, id: string, day: string, accounts: string[] = []): string {
  const a = AGENTS[kind];
  const list = accounts.length ? accounts.join(', ') : a.accounts;
  return [
    `Life Hub task: ${a.name} (week of ${dayLabel(day)}). Task id: ${id}`,
    '',
    `For ${a.what} (${list}), find the ${a.fields}.`,
    'Use my email (statements, payment confirmations, due date reminders) and my browser where it is connected. Ask me for anything only I can see.',
    'Only look. Do not make payments, change any account or setting, or contact anyone.',
    '',
    `When you are done, save the results so Life Hub shows them in this task. In my Google Sheet ${MONEY_SHEET_ID}, add rows to the "${AGENT_TAB}" tab. If the tab is missing, make it with this header row: ${AGENT_HEADER.join(' | ')}.`,
    `One row per account. Task = ${id}. Ran = today's date and time, the same on every row. Leave a column empty when it doesn't apply or you couldn't find it, and say why in Next step.`,
    'Add one more row with Account = Summary and a one or two sentence summary in Next step: what is due soonest and what needs me.',
    '',
    'If you cannot write to the sheet, end your reply with the same rows as plain text: a line that says LIFE HUB RESULTS, then the header row, then one row per line, columns split by |, so I can paste it into Life Hub.',
  ].join('\n');
}

/** A new Claude chat with the instructions filled in. */
export const claudeChatUrl = (prompt: string) => `https://claude.ai/new?q=${encodeURIComponent(prompt)}`;

const clean = (s: string | undefined) => (s || '').trim();

function rowFrom(cells: string[], at: (name: string) => number): AgentRow | null {
  const pick = (name: string) => clean(cells[at(name)]) || undefined;
  const account = pick('account');
  if (!account) return null;
  return { account, balance: pick('balance'), limit: pick('limit'), next: pick('next payment'), due: pick('due'), status: pick('status'), step: pick('next step') };
}

function finish(rows: AgentRow[], ran: string, via: AgentResult['via']): AgentResult | null {
  const sum = rows.find(r => r.account.toLowerCase() === 'summary');
  const rest = rows.filter(r => r !== sum);
  if (!rest.length && !sum) return null;
  return { ran, rows: rest, summary: sum?.step || sum?.status || undefined, via };
}

/** The newest run for this task id in the money sheet's "Agent results" tab (the last group of rows written). */
export function sheetResult(snap: MoneySnapshot | null, id: string): AgentResult | null {
  const v = snap?.tabs?.[AGENT_TAB]?.v;
  if (!v?.length) return null;
  const head = v.findIndex(r => clean(r[0]).toLowerCase() === 'task');
  if (head < 0) return null;
  const cols = v[head].map(c => clean(c).toLowerCase());
  const at = (name: string) => cols.indexOf(name);
  const mine = v.slice(head + 1).filter(r => clean(r[at('task')]) === id);
  if (!mine.length) return null;
  const ran = clean(mine[mine.length - 1][at('ran')]);
  const rows = mine.filter(r => clean(r[at('ran')]) === ran).map(r => rowFrom(r, at)).filter((r): r is AgentRow => Boolean(r));
  return finish(rows, ran, 'sheet');
}

/** Parse a pasted "LIFE HUB RESULTS" block (or bare `a | b | c` lines; a header line is skipped). */
export function parsePasted(text: string, now = new Date()): AgentResult | null {
  const lines = text.split(/\r?\n/).map(l => l.replace(/^\s*[-*]\s+/, '').replace(/^\||\|$/g, '').trim()).filter(l => l.includes('|'));
  if (!lines.length) return null;
  let cols = AGENT_HEADER.map(c => c.toLowerCase());
  const first = lines[0].split('|').map(c => clean(c).toLowerCase());
  let body = lines;
  if (first.includes('account')) {
    cols = first;
    body = lines.slice(1);
  }
  body = body.filter(l => !/^[\s|:-]+$/.test(l));
  const at = (name: string) => cols.indexOf(name);
  // Task and Ran are optional when pasting; read Ran from the first row that has one.
  let ran = '';
  const rows: AgentRow[] = [];
  for (const l of body) {
    const cells = l.split('|');
    if (at('ran') >= 0 && !ran) ran = clean(cells[at('ran')]);
    const r = rowFrom(cells, at);
    if (r) rows.push(r);
  }
  return finish(rows, ran || now.toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }), 'paste');
}

/** The sheet's result wins over a pasted one once it's there (it's the full write from the run). */
export const resultOf = (sheet: AgentResult | null, meta?: AgentRunMeta): AgentResult | null => sheet || meta?.pasted || null;

/** Every run in the "Agent results" tab: one per task id + Ran, in sheet order. */
export function sheetRuns(snap: MoneySnapshot | null): Array<{ id: string; result: AgentResult }> {
  const v = snap?.tabs?.[AGENT_TAB]?.v;
  if (!v?.length) return [];
  const head = v.findIndex(r => clean(r[0]).toLowerCase() === 'task');
  if (head < 0) return [];
  const cols = v[head].map(c => clean(c).toLowerCase());
  const at = (name: string) => cols.indexOf(name);
  const groups = new Map<string, { id: string; ran: string; rows: AgentRow[] }>();
  for (const r of v.slice(head + 1)) {
    const id = clean(r[at('task')]);
    if (!agentTaskOf(id)) continue;
    const ran = clean(r[at('ran')]);
    const g = groups.get(`${id}|${ran}`) || { id, ran, rows: [] };
    const row = rowFrom(r, at);
    if (row) g.rows.push(row);
    groups.set(`${id}|${ran}`, g);
  }
  return [...groups.values()].flatMap(g => {
    const result = finish(g.rows, g.ran, 'sheet');
    return result ? [{ id: g.id, result }] : [];
  });
}

const hash = (s: string) => {
  let h = 5381;
  for (let i = 0; i < s.length; i++) h = ((h * 33) ^ s.charCodeAt(i)) >>> 0;
  return h.toString(36);
};

/** The Fetching Refresh entry id for one run. */
export const agentRefreshId = (id: string, result: AgentResult) => `agent-${id}-${hash(`${result.via}|${result.ran}`)}`;

function refreshStatus(text = ''): RefreshStatus | undefined {
  const s = text.toLowerCase();
  if (!s) return undefined;
  if (/returned|reversed/.test(s)) return 'returned';
  if (/late|overdue|past/.test(s)) return 'pastdue';
  if (/missed|no payment|missing/.test(s)) return 'missing';
  if (/pending|processing|held|posted/.test(s)) return 'held';
  if (/paid|settled|cleared/.test(s)) return 'settled';
  return 'info';
}

function refreshStep(r: AgentRow): RefreshStep | undefined {
  const s = `${r.status || ''} ${r.step || ''}`.toLowerCase();
  if (/wait|pending|processing|on them|their reply|response/.test(s)) return 'waiting';
  if (/late|overdue|past due|missed|returned/.test(s)) return 'you';
  if (/\bcall\b|pay by|your move|you need|log in/.test((r.step || '').toLowerCase())) return 'you';
  if (/paid|settled|current|nothing to do|no action|\bok\b/.test(s)) return 'done';
  if (/\bdue\b/.test(s)) return 'you';
  return undefined;
}

/** One run as a Fetching Refresh entry. `day` = the day Life Hub copied it (YYYY-MM-DD). */
export function agentRefreshEntry(id: string, result: AgentResult, day: string): RefreshEntry {
  const task = agentTaskOf(id)!;
  const card = task.kind === 'card-verify';
  const rows: RefreshRow[] = result.rows.map(r => {
    const row: RefreshRow = { name: r.account };
    if (r.balance) row.bal = r.balance;
    if (r.limit) row.limit = r.limit;
    const due = r.next && r.due ? `${r.next} by ${r.due}` : r.next || r.due;
    if (due) row.due = due;
    const status = refreshStatus(r.status);
    if (status) row.status = status;
    const step = refreshStep(r);
    if (step) row.step = step;
    if (r.step) row.next = r.step;
    else if (r.status) row.next = r.status;
    return row;
  });
  return {
    id: agentRefreshId(id, result),
    title: `${dayLabel(day)} · ${card ? 'Card check' : 'Pay later check'} (Run agent)`,
    date: day,
    by: `Claude · Run agent${result.ran ? `, ${result.ran}` : ''}${result.via === 'paste' ? ' · pasted' : ''}`,
    background: `From this week's ${card ? 'Credit Card Update / Next Payment Amount Verification' : 'Paylater Date/Amount Verification'} task (week of ${dayLabel(task.day)}).`,
    ...(result.summary ? { summary: result.summary } : {}),
    rows,
  };
}
