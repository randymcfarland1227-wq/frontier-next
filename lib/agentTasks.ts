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
 */
import type { MoneySnapshot } from './money';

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
