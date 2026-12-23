'use client';

import type { LogSpaceId } from '../../lib/types';
import { WeighStrip } from './CompletionLog';

type LogSite = {
  id: LogSpaceId;
  label: string;
  name: string;
  url: string;
  /** Can it run inside Life Hub with its real data? */
  embed: boolean;
  note?: string;
};

const SITES: Record<LogSpaceId, LogSite> = {
  body: { id: 'body', label: 'Body', name: 'Daylight Matrix', url: 'https://randymcfarland1227-wq.github.io/', embed: true },
  musichub: { id: 'musichub', label: 'Music', name: 'My Music Hub', url: 'https://my-music-hub.randymcfarland1227.workers.dev/', embed: true },
  marvel: {
    id: 'marvel',
    label: 'Marvel',
    name: "Marvel's Den",
    url: 'https://marvels-den.randymcfarland1227.workers.dev/',
    embed: false,
    note:
      "Marvel's logs are saved in your browser for the Den's own address, behind its own sign-in. Shown inside Life Hub, a browser keeps that storage and sign-in separate, so the Den would look empty here — open it in its own window to log.",
  },
};

/**
 * One log site (food + movement, music sessions, Marvel), each its own sidebar page. Sites that
 * can run inside Life Hub with their real data are embedded; the rest open in their own window.
 */
export function LogsView({ id }: { id: LogSpaceId }) {
  const site = SITES[id];
  return (
    <div className={`settings-view logs-view${site.embed ? ' is-embed' : ''}`}>
      <div className="why-tabs">
        <h1 className="sk-title logs-title">{site.label}</h1>
        <a className="row-action ghost" href={site.url} target="_blank" rel="noopener noreferrer">
          Open {site.name} ↗
        </a>
      </div>
      {id === 'body' ? <WeighStrip /> : null}
      {site.embed ? (
        <iframe key={site.id} className="why-flow-frame" src={site.url} title={site.name} loading="lazy" allow="clipboard-write; microphone" />
      ) : (
        <div className="logs-card glass-panel">
          <h2>{site.name}</h2>
          <p className="review-lede">{site.note}</p>
          <a className="row-action" href={site.url} target="_blank" rel="noopener noreferrer">
            Open {site.name} ↗
          </a>
        </div>
      )}
    </div>
  );
}
