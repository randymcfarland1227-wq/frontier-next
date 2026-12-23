'use client';

import { useState } from 'react';
import { useDayKey } from '../../lib/dayKey';
import { replyByLabel, responseWho, waitingLabel } from '../../lib/responses';
import type { TaskItem } from '../../lib/types';
import { Icon } from '../sticker/Icon';
import './response-required.css';

/** The red box at the very top of Home: companies waiting on an answer (lib/responses.ts). Gone when there are none. */
export function ResponseRequired({ items, onResponded }: { items: TaskItem[]; onResponded: (task: TaskItem) => void }) {
  const today = useDayKey();
  // "I responded" asks once more: a stray tap would take an interview request off the page.
  const [asking, setAsking] = useState<string | null>(null);
  // Long asks show two lines; tap for the rest.
  const [full, setFull] = useState<string | null>(null);
  if (!items.length) return null;
  return (
    <section className="rr-box" aria-label="Response required">
      <header className="rr-head">
        <Icon name="bell" size={18} />
        <h2>Response required</h2>
        <span className="rr-count">{items.length}</span>
      </header>
      <ul className="rr-list">
        {items.map(t => {
          const { company, role } = responseWho(t.detail);
          const waiting = waitingLabel(t.received, today);
          const by = replyByLabel(t.due, today);
          const link = /^https?:\/\//i.test(t.originUrl || '') ? t.originUrl : undefined;
          return (
            <li key={t.id} className="rr-row">
              <p className="rr-who"><b>{company || 'Role Hub'}</b>{role ? <span>{role}</span> : null}</p>
              <p className="rr-when">
                {waiting ? <b>{waiting}</b> : null}
                {by ? <span className={by.late ? 'is-late' : undefined}>{by.text}</span> : null}
              </p>
              <button type="button" className={`rr-what${full === t.id ? ' is-full' : ''}`} aria-expanded={full === t.id} title={t.title} onClick={() => setFull(full === t.id ? null : t.id)}><span>{t.title}</span></button>
              <div className="rr-acts">
                {asking === t.id ? (
                  <>
                    <button type="button" className="rr-btn is-main" onClick={() => { setAsking(null); onResponded(t); }}>Yes, I replied</button>
                    <button type="button" className="rr-btn" onClick={() => setAsking(null)}>Not yet</button>
                  </>
                ) : (
                  <>
                    {link ? <a className="rr-btn is-main" href={link} target="_blank" rel="noopener noreferrer">Open message</a> : null}
                    <button type="button" className="rr-btn" onClick={() => setAsking(t.id)}>I responded</button>
                  </>
                )}
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
