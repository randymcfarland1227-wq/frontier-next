/**
 * One "Move to B-list" for any row, whatever kind of key it has (2026-12-23):
 *  - `<site>:<id>`        a site's own task → that site's B-list (lib/roleShelves `bl:<site>:<id>`)
 *  - `<site>:self:<id>`   a Self task filed under a site → the Self item's `blist` (shows on that site's B-list)
 *  - `self:<id>`          a Self task → the Self page's B-list
 *  - `<site>:list:<id>`   a Hub list → the list's `blist`
 * Project steps (`self:ftask:…`), projects and the automatic Ship Items list have no B-list.
 */
import { setSelfBList } from './adapters/self';
import { isBListSite, setSiteBList } from './roleShelves';
import { loadSiteLists, setListBList } from './siteLists';

export function bListMove(itemKey: string): ((on: boolean) => void) | undefined {
  const at = itemKey.indexOf(':');
  if (at < 1) return;
  const site = itemKey.slice(0, at);
  const id = itemKey.slice(at + 1);
  // Habits stay in Daily Rhythm (TickTick owns them).
  if (!id || id.startsWith('ftask:') || id.startsWith('habit-')) return;
  // Resale sends real tasks with ids like `list:<inventory id>`: only a list Life Hub holds is a Hub list.
  const hubList = id.startsWith('list:') ? loadSiteLists()[id.slice(5)] : undefined;
  if (hubList && !hubList.gone) return (on) => setListBList(hubList.id, on);
  if (id.startsWith('list:shipping:')) return;
  if (site === 'self') return (on) => { setSelfBList(id, on); };
  if (id.startsWith('self:')) return (on) => { setSelfBList(id.slice(5), on); };
  if (!isBListSite(site)) return;
  return (on) => setSiteBList(site, id, on);
}
