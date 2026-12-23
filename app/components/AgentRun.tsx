'use client';

/**
 * Run agent card at the top of the pop-out for the two repeating money checks Claude does
 * (credit card update, pay later check). See lib/agentTasks.ts for how a run's findings come back.
 */
import { useEffect, useState } from 'react';
import { agentPrompt, agentTaskOf, claudeChatUrl, parsePasted, resultOf, sheetResult, type AgentRow } from '../../lib/agentTasks';
import { loadCachedMoney, type MoneySnapshot } from '../../lib/money';
import { setMeta, useMoneyMeta } from '../../lib/moneyMeta';
import { LOCAL_WRITE_EVENT } from '../../lib/storage';
import { copyText } from '../../lib/copyText';
import { copyRunToRefresh } from '../../lib/agentRefresh';

/** The money sheet as Life Hub last read it; follows each new read. */
function useCachedMoney(): MoneySnapshot | null {
  const [snap, setSnap] = useState<MoneySnapshot | null>(() => loadCachedMoney());
  useEffect(() => {
    const on = (e: Event) => {
      if ((e as CustomEvent).detail === 'lifehub-money-cache') setSnap(loadCachedMoney());
    };
    window.addEventListener(LOCAL_WRITE_EVENT, on);
    return () => window.removeEventListener(LOCAL_WRITE_EVENT, on);
  }, []);
  return snap;
}

const when = (iso: string) =>
  new Date(iso).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });

/** Colors a status word: paid / ok → done, overdue / late → alert, due → needs. */
function tone(status = ''): string {
  const s = status.toLowerCase();
  if (/late|overdue|past|missed|return/.test(s)) return 'is-alert';
  if (/due|soon|pending|held/.test(s)) return 'is-needs';
  if (/paid|ok|current|settled|clear/.test(s)) return 'is-done';
  return '';
}

function Tile({ r }: { r: AgentRow }) {
  return (
    <li className={`plan-agent-tile ${tone(r.status)}`}>
      <div className="plan-agent-tile-top">
        <strong>{r.account}</strong>
        {r.status ? <span className="plan-agent-chip">{r.status}</span> : null}
      </div>
      {r.next || r.due ? (
        <div className="plan-agent-pay">
          <b>{r.next || '—'}</b>
          {r.due ? <small>by {r.due}</small> : null}
        </div>
      ) : null}
      {r.balance || r.limit ? (
        <div className="plan-agent-bal">
          {r.balance ? <span>Balance {r.balance}</span> : null}
          {r.limit ? <span>Limit {r.limit}</span> : null}
        </div>
      ) : null}
      {r.step ? <p className="plan-agent-step">{r.step}</p> : null}
    </li>
  );
}

export function AgentRun({ itemKey, accounts }: { itemKey: string; accounts: string[] }) {
  const task = agentTaskOf(itemKey);
  const snap = useCachedMoney();
  const { get } = useMoneyMeta();
  const [pasting, setPasting] = useState(false);
  const [pasteText, setPasteText] = useState('');
  const [flash, setFlash] = useState('');
  if (!task) return null;
  const metaKey = `agent:${task.id}`;
  const meta = get(metaKey)?.agentRun;
  const result = resultOf(sheetResult(snap, task.id), meta);
  const prompt = agentPrompt(task.kind, task.id, task.day, accounts);

  const say = (text: string) => {
    setFlash(text);
    window.setTimeout(() => setFlash(''), 6000);
  };
  const run = () => {
    void copyText(prompt);
    window.open(claudeChatUrl(prompt), '_blank', 'noopener,noreferrer');
    setMeta(metaKey, { agentRun: { ...meta, started: new Date().toISOString() } });
    say('Opened a new Claude chat with the instructions. They’re copied too, in case the chat opens empty.');
  };
  const copy = () => {
    void copyText(prompt).then(ok => say(ok ? 'Copied. Paste it into Claude Duet to run it there.' : 'Couldn’t copy here. Use Run agent instead.'));
  };
  const savePaste = () => {
    const parsed = parsePasted(pasteText);
    if (!parsed) return say('I couldn’t find any rows in that. Paste the lines under LIFE HUB RESULTS.');
    setMeta(metaKey, { agentRun: { ...meta, pasted: parsed } });
    copyRunToRefresh(task.id, parsed);
    setPasteText('');
    setPasting(false);
    say(`Saved ${parsed.rows.length} account${parsed.rows.length === 1 ? '' : 's'} to this week’s task and the Fetching Refresh log.`);
  };

  const what = task.kind === 'card-verify' ? 'each card' : 'each pay later plan';
  const status = result
    ? `Findings from ${result.ran || 'the last run'}${result.via === 'paste' ? ' · pasted' : ''} · also in Fetching Refresh`
    : meta?.started
      ? `Started ${when(meta.started)}. Findings show up here once the run saves them.`
      : `Claude checks ${what}: balance, next payment, due date and status. The findings land here.`;

  return (
    <section className={`plan-agent${result ? ' has-result' : ''}`} aria-labelledby="plan-agent-h">
      <div className="plan-agent-head">
        <span className="plan-agent-orb" aria-hidden="true">✦</span>
        <div>
          <h3 id="plan-agent-h">Agent check</h3>
          <p className="plan-agent-status">{status}</p>
        </div>
      </div>

      {result?.summary ? <p className="plan-agent-summary">{result.summary}</p> : null}
      {result?.rows.length ? (
        <ul className="plan-agent-grid">
          {result.rows.map((r, i) => <Tile key={`${r.account}-${i}`} r={r} />)}
        </ul>
      ) : null}

      <div className="plan-agent-actions">
        <button type="button" className="plan-agent-run" onClick={run} title="Opens a new Claude chat with this week’s check filled in">
          {result ? 'Run again' : 'Run agent'}
        </button>
        <button type="button" className="plan-agent-ghost" onClick={copy} title="Copy the instructions to paste into Claude Duet">
          Copy for Duet
        </button>
        <button type="button" className="plan-agent-ghost" onClick={() => setPasting(!pasting)} aria-expanded={pasting}>
          Paste results
        </button>
        {meta?.pasted ? (
          <button type="button" className="plan-agent-ghost" onClick={() => setMeta(metaKey, { agentRun: { ...meta, pasted: undefined } })} title="Remove the pasted findings">
            Clear pasted
          </button>
        ) : null}
      </div>

      {pasting ? (
        <div className="plan-agent-paste">
          <textarea
            value={pasteText}
            onChange={e => setPasteText(e.target.value)}
            rows={4}
            placeholder="Paste the LIFE HUB RESULTS lines from the chat"
            aria-label="Paste the results from the Claude chat"
          />
          <button type="button" className="plan-agent-run" onClick={savePaste} disabled={!pasteText.trim()}>
            Save to this task
          </button>
        </div>
      ) : null}
      {flash ? <p className="plan-agent-flash" role="status">{flash}</p> : null}
    </section>
  );
}
