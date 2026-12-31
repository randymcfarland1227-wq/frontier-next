/**
 * "Pay later restarts" in Schedule › Upcoming (Randy, Dec 31): one short row, and a pop-out with when each paused pay
 * later plan starts charging again, how often, how much, and which email it came from. The plans are his private
 * money details, kept in synced moneyMeta (lib/payLaterRestarts.ts), never in this public code. They arrive by a
 * `#plr=` link; PayLaterRestartsImport (mounted once in life-hub.tsx) asks before saving them.
 * Nothing here changes anything at the pay later company, in Money's bills, the sheet or TickTick.
 */
import { useEffect, useState, type CSSProperties } from 'react';
import { Dialog } from '../sticker/Dialog';
import { Icon } from '../sticker/Icon';
import { Row } from '../sticker/kit';
import { useDayKey } from '../../lib/dayKey';
import { useMoneyMeta } from '../../lib/moneyMeta';
import { RESTART_HASH, dayDate, daysUntil, decodeRestarts, nextRestart, removeRestart, restartsFrom, restartsShowing, saveRestarts, whenText, type PlanRestart } from '../../lib/payLaterRestarts';
import './pay-later-restarts.css';

const longDay = (key: string) => dayDate(key).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
const shortDay = (key: string) => dayDate(key).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
const cash = (n: number) => `$${n.toFixed(2)}`;

const usePlans = () => restartsFrom(useMoneyMeta().meta);

/** The row in Upcoming. Hidden when no plan is saved, or once every plan has been running for a week. */
export function PayLaterRestarts() {
  useDayKey(); // re-count the days when the date changes
  const plans = usePlans();
  const [open, setOpen] = useState(false);
  if (!restartsShowing(plans)) return null;
  const next = nextRestart(plans);
  const days = next ? daysUntil(next.restart) : undefined;
  return (
    <>
      <Row
        className="plr-row"
        lead={<span className="plr-lead" aria-hidden="true"><Icon name="repeat" size={13} /></span>}
        title="Pay later restarts"
        sub={plans.map((p) => p.name).join(' · ')}
        value={next && days !== undefined ? <span className="plr-when">{next.name} {whenText(days)}</span> : 'All running'}
        hint={`When ${plans.map((p) => p.name).join(' and ')} payments start again, and how often`}
        onOpen={() => setOpen(true)}
      />
      {open ? <RestartsPop plans={plans} close={() => setOpen(false)} /> : null}
    </>
  );
}

function RestartsPop({ plans, close }: { plans: PlanRestart[]; close: () => void }) {
  useEffect(() => {
    if (!plans.length) close();
  }, [plans.length, close]);
  return (
    <Dialog label="Pay later restarts" onClose={close} className="plr-pop">
      <header className="plr-pop-head">
        <span className="plr-pop-ico" aria-hidden="true"><Icon name="calendar" size={16} /></span>
        <div className="plr-pop-titles">
          <h2 className="plr-pop-title">Pay later restarts</h2>
          <p className="plr-pop-sub">When each paused plan starts charging again</p>
        </div>
        <button type="button" className="sk-btn is-small is-icon is-quiet plr-pop-x" onClick={close} aria-label="Close" data-autofocus>
          <Icon name="close" size={14} />
        </button>
      </header>
      <div className="plr-plans">
        {plans.map((p, i) => <PlanCard key={p.id} plan={p} index={i} />)}
      </div>
      <p className="plr-pop-foot">Kept in your private Life Hub data. This is a view only: it doesn&rsquo;t change anything with the companies, in Money&rsquo;s bills, the sheet or TickTick.</p>
    </Dialog>
  );
}

function PlanCard({ plan, index }: { plan: PlanRestart; index: number }) {
  const days = daysUntil(plan.restart);
  const running = days < 0;
  const nextPay = plan.schedule?.find((s) => daysUntil(s.date) >= 0);
  return (
    <section className="plr-plan" style={{ '--i': index } as CSSProperties} aria-label={plan.name}>
      <header className="plr-plan-head">
        <h3 className="plr-plan-name">{plan.name}</h3>
        <span className={`plr-plan-state${running ? ' is-running' : ''}`}>
          <span className="plr-pulse" aria-hidden="true" />
          {running ? 'Payments running' : `Paused, ${whenText(days)}`}
        </span>
      </header>
      <p className="plr-plan-deal">{plan.deal}</p>
      <dl className="plr-facts">
        <div>
          <dt>Starts again</dt>
          <dd><b>{longDay(plan.restart)}</b>{plan.restartExact ? null : <span className="plr-tag" title="Counted from what the company wrote, not a date it gave">My count</span>}<small>{plan.restartNote}</small></dd>
        </div>
        <div>
          <dt>How often</dt>
          <dd><b>{plan.every}</b><small>{plan.everyNote}</small></dd>
        </div>
        <div>
          <dt>Each payment</dt>
          <dd><b>{plan.amount}</b><small>{plan.amountNote}</small></dd>
        </div>
      </dl>
      {plan.schedule ? (
        <div className="plr-sched">
          <p className="plr-sched-h">Payment by payment <span className="plr-tag" title="Counted from the plan's terms, not a list the company sent">My count</span></p>
          <ol className="plr-sched-list">
            {plan.schedule.map((s, n) => {
              const past = daysUntil(s.date) < 0;
              const isNext = nextPay?.date === s.date;
              return (
                <li key={s.date} className={`plr-pay${past ? ' is-past' : ''}${isNext ? ' is-next' : ''}`} style={{ '--n': n } as CSSProperties}>
                  <span className="plr-pay-day">{shortDay(s.date)}</span>
                  <span className="plr-pay-amt">{cash(s.amount)}</span>
                  {isNext ? <span className="plr-pay-next">Next</span> : null}
                </li>
              );
            })}
          </ol>
          {plan.scheduleNote ? <p className="plr-note">{plan.scheduleNote}</p> : null}
        </div>
      ) : null}
      {plan.rules ? (
        <ul className="plr-rules">
          {plan.rules.map((r) => <li key={r}>{r}</li>)}
        </ul>
      ) : null}
      <footer className="plr-plan-foot">
        {plan.source ? <p className="plr-src"><Icon name="mail" size={12} /> {plan.source}{plan.readOn ? ` Read ${shortDay(plan.readOn)}.` : ''}</p> : <span />}
        <RemoveButton plan={plan} />
      </footer>
    </section>
  );
}

/** Take a plan off Life Hub once it's paid off or no longer true (two taps, so a stray click can't). */
function RemoveButton({ plan }: { plan: PlanRestart }) {
  const [sure, setSure] = useState(false);
  return sure ? (
    <span className="plr-remove">
      <button type="button" className="sk-btn is-small is-quiet plr-remove-yes" onClick={() => removeRestart(plan.id)}>Remove {plan.name}</button>
      <button type="button" className="sk-btn is-small is-quiet" onClick={() => setSure(false)}>Keep</button>
    </span>
  ) : (
    <button type="button" className="sk-btn is-small is-quiet plr-remove" onClick={() => setSure(true)}>Remove</button>
  );
}

/**
 * Opens on a `#plr=` link: shows what the link holds and saves it only on Add. The link part after # stays in his
 * browser (it's never sent to a server), and it's wiped from the address bar either way.
 */
export function PayLaterRestartsImport() {
  const [plans, setPlans] = useState<PlanRestart[]>([]);
  useEffect(() => {
    const read = () => {
      if (!RESTART_HASH.test(window.location.hash)) return;
      setPlans(decodeRestarts(window.location.hash));
      window.history.replaceState(null, '', window.location.pathname + window.location.search);
    };
    read();
    window.addEventListener('hashchange', read);
    return () => window.removeEventListener('hashchange', read);
  }, []);
  if (!plans.length) return null;
  const close = () => setPlans([]);
  return (
    <Dialog label="Add pay later restarts" onClose={close} className="plr-pop plr-import">
      <header className="plr-pop-head">
        <span className="plr-pop-ico" aria-hidden="true"><Icon name="calendar" size={16} /></span>
        <div className="plr-pop-titles">
          <h2 className="plr-pop-title">Add {plans.length === 1 ? 'this pay later restart' : `these ${plans.length} pay later restarts`}?</h2>
          <p className="plr-pop-sub">They&rsquo;ll show in Upcoming and stay in your private Life Hub data</p>
        </div>
      </header>
      <ul className="plr-import-list">
        {plans.map((p) => (
          <li key={p.id}>
            <b>{p.name}</b>
            <span>Starts again {longDay(p.restart)} · {p.every.toLowerCase()} · {/\d/.test(p.amount) ? p.amount : `amount ${p.amount.toLowerCase()}`}</span>
          </li>
        ))}
      </ul>
      <footer className="plr-import-acts">
        <button type="button" className="sk-btn is-quiet" onClick={close}>Not now</button>
        <button type="button" className="sk-btn is-prominent" data-autofocus onClick={() => { saveRestarts(plans); close(); }}>Add to Life Hub</button>
      </footer>
    </Dialog>
  );
}
