import { addSelfItems, setSelfHome } from './adapters/self';
import { createSiteList, openSiteList } from './siteLists';
import type { SourceId } from './types';

type Task = { text: string; done: boolean; note?: string; due?: string; pin?: string; fin?: { key: string; label: string } };

/** How a Self task is keyed on a site: its own id on Self, `self:<id>` anywhere else. */
const keyOn = (site: string, selfId: string) => (site === 'self' ? selfId : `self:${selfId}`);

/**
 * Turn a focus-card list into a list on a site (Self, Finances, Role Hub…), keeping its name.
 * Open rows only (done ones are finished):
 *  - a task already on that site stays the same task;
 *  - a linked Self task moves there (its home changes);
 *  - anything else (typed steps, bills, tasks from other sites) becomes a Self task homed on that site.
 * Returns the new site list's id.
 */
export function moveListToSite(list: { name: string; tasks: Task[] }, site: SourceId, open = true): string {
  const ids: string[] = [];
  const fresh: Array<{ title: string; home: string; detail?: string; due?: string }> = [];
  const order: Array<number | string> = [];
  for (const t of list.tasks) {
    if (t.done) continue;
    const pin = t.pin?.match(/^([^:]+):(.+)$/);
    if (pin && pin[1] === site) {
      order.push(pin[2]);
      continue;
    }
    if (pin && pin[1] === 'self') {
      const selfId = pin[2].replace(/^self:/, '');
      setSelfHome(selfId, site === 'self' ? undefined : site);
      order.push(keyOn(site, selfId));
      continue;
    }
    order.push(fresh.length);
    fresh.push({ title: t.fin?.label || t.text, home: site, detail: t.note, due: t.due });
  }
  const made = fresh.length ? addSelfItems(fresh).slice(0, fresh.length) : [];
  for (const o of order) ids.push(typeof o === 'number' ? keyOn(site, made[o].id) : o);
  const id = createSiteList(site, list.name, ids);
  if (open) window.setTimeout(() => openSiteList(id), 0);
  return id;
}
