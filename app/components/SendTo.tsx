'use client';

/**
 * "Send to…" for a Self capture or voice memo (Randy 2026-12-26). One glass pop-out, two chunks that open on click:
 *  - Music Hub: becomes a lyric or rhythm idea (keeps a voice memo's recording) or a note, reference, question,
 *    research or task in the Music Hub area he picks (lib/sendToMusic.ts). Once Music Hub saves it, the capture
 *    is archived here with where it went.
 *  - A task on a site: the existing Make task (Self, Finances, Repair Log…), via the page's promote handler.
 * Used from the capture pop-out, the Self catch-list row menu, Jots' Self rows and the voice memo list.
 */

import { useEffect, useRef, useState } from 'react';
import type { Capture } from '../../lib/captures';
import {
  MUSIC_AREAS,
  MUSIC_SEND_GROUPS,
  defaultMusicKind,
  isIdeaKind,
  musicKindLabel,
  sendCaptureToMusic,
  type MusicArea,
  type MusicSendKind,
  type MusicSent,
} from '../../lib/sendToMusic';
import { Dialog } from '../sticker/Dialog';
import { Icon } from '../sticker/Icon';
import './send-to.css';

/** Sites a capture can become a task on ('' = Self). */
export const SITE_TARGETS: Array<[string, string]> = [
  ['', 'Self'],
  ['radall', 'Finances'],
  ['repair', 'Repair Log'],
  ['role', 'Role Hub'],
  ['move', 'Move OS'],
  ['income', 'Venture Lab'],
  ['resale', 'Resale Hub'],
  ['candle', 'Peculiar Candle'],
];

export type SendToProps = {
  capture: Capture;
  onPatch: (id: string, patch: Partial<Capture>) => void;
  /** Make it a task on a site (the page's promoteCapture). Without it, only Music Hub shows. */
  onPromote?: (capture: Capture, opts?: { home?: string }) => void;
  onClose: () => void;
  /** Open on the Music Hub chunk */
  startOn?: 'music' | 'sites';
};

export function SendTo({ capture, onPatch, onPromote, onClose, startOn }: SendToProps) {
  const [chunk, setChunk] = useState<'music' | 'sites' | null>(startOn || null);
  const [kind, setKind] = useState<MusicSendKind>(() => defaultMusicKind(capture));
  const [area, setArea] = useState<MusicArea>('songwriting');
  const [state, setState] = useState<'idle' | 'sending' | 'error'>('idle');
  const [error, setError] = useState('');
  const [sent, setSent] = useState<MusicSent | null>(null);
  const voice = capture.kind === 'voice' && Boolean(capture.audio);
  // The capture leaves its list as soon as it's archived, which would take this pop-out with it in some lists,
  // so the archive is applied when the pop-out closes (or unmounts), after Randy has seen it went through.
  const pending = useRef<Partial<Capture> | null>(null);
  const patchNow = useRef(onPatch);
  useEffect(() => {
    patchNow.current = onPatch;
  });
  useEffect(
    () => () => {
      if (pending.current) patchNow.current(capture.id, pending.current);
      pending.current = null;
    },
    [capture.id],
  );
  const close = () => {
    if (pending.current) onPatch(capture.id, pending.current);
    pending.current = null;
    onClose();
  };
  const idea = isIdeaKind(kind);

  const send = async () => {
    setState('sending');
    setError('');
    try {
      const where = await sendCaptureToMusic(capture, kind, area);
      pending.current = { status: 'parked', sentTo: where };
      setSent(where);
      setState('idle');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Music Hub didn’t save it. Try again.');
      setState('error');
    }
  };

  const toggle = (c: 'music' | 'sites') => setChunk((v) => (v === c ? null : c));

  return (
    <Dialog label={`Send ${capture.title}`} onClose={close} className="sk-send-pop" dataSite="music">
      <header className="sk-send-head">
        <span className="sk-send-kind">
          <Icon name={capture.kind === 'voice' ? 'mic' : 'sparkles'} size={12} /> Send to…
        </span>
        <button type="button" className="sk-send-close" onClick={close} aria-label="Close">
          <Icon name="close" size={14} />
        </button>
      </header>
      <h3 className="sk-send-title">{capture.title}</h3>

      {sent ? (
        <div className="sk-send-done" role="status">
          <p>
            <Icon name="check" size={14} /> It’s in Music Hub as a {musicKindLabel(sent.kind).toLowerCase()}
            {sent.area ? ` in ${MUSIC_AREAS.find((a) => a.id === sent.area)?.label}` : ''}, and it left Self. Restore in Self’s archive brings it back.
          </p>
          <div className="sk-send-acts">
            <button type="button" className="sk-send-main" data-autofocus onClick={close}>
              Done
            </button>
            <a className="sk-send-out" href={sent.url} target="_blank" rel="noreferrer">
              Open in Music Hub <Icon name="external" size={10} />
            </a>
          </div>
        </div>
      ) : (
        <div className="sk-send-chunks">
          <section className={`sk-send-chunk${chunk === 'music' ? ' is-open' : ''}${chunk && chunk !== 'music' ? ' is-dim' : ''}`} style={{ ['--h' as string]: 300 }}>
            <button type="button" className="sk-send-face" aria-expanded={chunk === 'music'} onClick={() => toggle('music')} data-autofocus>
              <Icon name="music" size={16} />
              <span>
                <strong>Music Hub</strong>
                <small>As an idea, note, reference or to-do</small>
              </span>
            </button>
            {chunk === 'music' ? (
              <div className="sk-send-body">
                {MUSIC_SEND_GROUPS.map((g, gi) => (
                  <div key={g.id} className="sk-send-group">
                    <div className="sk-send-gh">
                      {g.label} <small>{g.note}</small>
                    </div>
                    <div className="sk-send-pills" role="radiogroup" aria-label={g.label}>
                      {g.kinds.map((k, ki) => (
                        <button
                          key={k.id}
                          type="button"
                          role="radio"
                          aria-checked={kind === k.id}
                          className={`sk-send-pill${kind === k.id ? ' is-on' : ''}`}
                          style={{ ['--i' as string]: gi * 2 + ki }}
                          onClick={() => setKind(k.id)}
                        >
                          {k.label}
                        </button>
                      ))}
                    </div>
                  </div>
                ))}
                {idea ? null : (
                  <div className="sk-send-group">
                    <div className="sk-send-gh">Where in Music Hub</div>
                    <div className="sk-send-pills" role="radiogroup" aria-label="Music Hub area">
                      {MUSIC_AREAS.map((a, ai) => (
                        <button
                          key={a.id}
                          type="button"
                          role="radio"
                          aria-checked={area === a.id}
                          className={`sk-send-pill${area === a.id ? ' is-on' : ''}`}
                          style={{ ['--i' as string]: ai }}
                          onClick={() => setArea(a.id)}
                        >
                          {a.label}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
                {voice && !idea ? <p className="sk-send-note">The recording stays in Life Hub. Music Hub gets the title and anything written on it. Pick a lyric or rhythm idea to send the recording too.</p> : null}
                {state === 'error' ? <p className="sk-send-err" role="alert">{error}</p> : null}
                <div className="sk-send-acts">
                  <button type="button" className="sk-send-main" onClick={() => void send()} disabled={state === 'sending'}>
                    {state === 'sending' ? 'Sending…' : `Send as ${musicKindLabel(kind).toLowerCase()}`}
                  </button>
                  <span className="sk-send-hint">It leaves Self only once Music Hub has saved it.</span>
                </div>
              </div>
            ) : null}
          </section>

          {onPromote ? (
            <section className={`sk-send-chunk${chunk === 'sites' ? ' is-open' : ''}${chunk && chunk !== 'sites' ? ' is-dim' : ''}`} style={{ ['--h' as string]: 190 }}>
              <button type="button" className="sk-send-face" aria-expanded={chunk === 'sites'} onClick={() => toggle('sites')}>
                <Icon name="check" size={16} />
                <span>
                  <strong>A task on a site</strong>
                  <small>Self, Finances, Role Hub and the rest</small>
                </span>
              </button>
              {chunk === 'sites' ? (
                <div className="sk-send-body">
                  <div className="sk-send-pills">
                    {SITE_TARGETS.map(([id, name], i) => (
                      <button
                        key={id || 'self'}
                        type="button"
                        className="sk-send-pill"
                        style={{ ['--i' as string]: i }}
                        onClick={() => {
                          onPromote(capture, id ? { home: id } : undefined);
                          onClose();
                        }}
                      >
                        {name}
                      </button>
                    ))}
                  </div>
                  <p className="sk-send-note">Makes it a task there, with its details, links and steps. It stays in Self marked as a task, like Make task does now.</p>
                </div>
              ) : null}
            </section>
          ) : null}
        </div>
      )}
    </Dialog>
  );
}
