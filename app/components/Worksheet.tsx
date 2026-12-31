"use client";

/**
 * Today › Worksheet: scratch documents like a quick Google Doc. A list of saved sheets (new / open / delete),
 * a title, a formatting toolbar, and @ to link a task, focus card, goal or money item (the link opens it).
 * Saves as you type (lib/worksheets.ts), and cloud sync carries it to other devices.
 * Shows 1, 2 (left/right) or 4 (2×2) worksheets at once, each square with its own night and day
 * background (lib/worksheetPanes.ts). With more than one, the active square's toolbar sits in one shared bar.
 * A split or square can be saved as a grid (lib/worksheetGrids.ts) and reopened with the same worksheets; going from
 * one worksheet to a split or square starts a fresh grid with the other squares empty.
 */

import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent as ReactKeyboardEvent, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { cleanHtml, deleteWorksheet, newWorksheet, OPEN_WORKSHEET_EVENT, saveWorksheet, useWorksheets, type Worksheet } from "../../lib/worksheets";
import { DAY_TINTS, NIGHT_TINTS, ZOOMS, zoomStep, freshGrid, paneIds, placeIn, readPanes, relayout, savePanes, tintOf, type PaneLayout, type PaneTint, type PanesState } from "../../lib/worksheetPanes";
import { deleteGrid, gridName, newGrid, saveGrid, useWorksheetGrids, type WorksheetGrid } from "../../lib/worksheetGrids";
import { Dialog } from "../sticker/Dialog";
import { readSaved, writeSaved } from "../../lib/storage";
import { Icon } from "../sticker/Icon";
import { sheetOf, shown, evaluateSheet, type SheetData } from "../../lib/sheetFormula";
import { SheetGrid } from "./WorksheetSheet";
import type { SheetBills } from "../../lib/overdueFill";
import "./worksheet-panes.css";

export type MentionOpt = { key: string; label: string; sub?: string; group: string };

const SIZES: [string, string][] = [["2", "Small"], ["3", "Normal"], ["5", "Large"], ["6", "Huge"]];
const BLOCKS: [string, string][] = [["P", "Text"], ["H1", "Title"], ["H2", "Heading"], ["H3", "Subheading"], ["BLOCKQUOTE", "Quote"]];
const COLORS = ["#1f2328", "#f6f8fa", "#d1242f", "#e16f24", "#bf8700", "#1a7f37", "#0969da", "#8250df", "#bf3989", "#6e7781"];
const MARKS = ["#fff3a3", "#ffd6a5", "#c9f2c7", "#bde0fe", "#ffc8dd", "transparent"];

const fmtWhen = (iso: string) => {
  const d = new Date(iso);
  const today = new Date();
  return d.toDateString() === today.toDateString()
    ? d.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })
    : d.toLocaleDateString([], { month: "short", day: "numeric" });
};
const plainOf = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").replace(/\s+/g, " ").trim();
/** The sheet's visible values as one line (for search and the list preview). */
const sheetText = (d?: SheetData) => {
  if (!d || !d.cells || !Object.keys(d.cells).length) return "";
  const v = evaluateSheet(d.cells);
  return Object.entries(d.cells).map(([k, raw]) => shown(raw, v[k])).join(" ");
};

const LAYOUTS: { n: PaneLayout; label: string }[] = [
  { n: 1, label: "One worksheet" },
  { n: 2, label: "Two side by side" },
  { n: 4, label: "Four in a square" },
];
const isNight = () => typeof document !== "undefined" && document.querySelector(".frontier-shell")?.getAttribute("data-color-mode") === "dark";

/** The three-button switch: one, two (left/right) or four (2×2) squares. */
function LayoutSwitch({ layout, onLayout, rail }: { layout: PaneLayout; onLayout: (n: PaneLayout) => void; rail?: boolean }) {
  return (
    <div className={`sk-ws-layout${rail ? " is-rail" : ""}`} role="group" aria-label="How many worksheets to show">
      {rail ? null : <small>Show</small>}
      {LAYOUTS.map((l) => (
        <button key={l.n} type="button" className={layout === l.n ? "is-on" : ""} aria-pressed={layout === l.n} title={l.label} aria-label={l.label} onClick={() => onLayout(l.n)}>
          <span className={`sk-ws-glyph is-${l.n}`} aria-hidden="true">{Array.from({ length: l.n }, (_, i) => <i key={i} />)}</span>
        </button>
      ))}
    </div>
  );
}

export function WorksheetTab({ mentions, openMention, bills }: { mentions: MentionOpt[]; openMention: (key: string) => void; bills?: SheetBills }) {
  const store = useWorksheets();
  const sheets = useMemo(() => Object.values(store).filter((s) => !s.gone).sort((a, b) => b.at.localeCompare(a.at)), [store]);
  const [openId, setOpenIdState] = useState<string>(() => readSaved<string>("sk-worksheet-open", ""));
  // Squares 2–4, the layout and each square's colours (lib/worksheetPanes.ts).
  const [panes, setPanesState] = useState<PanesState>(() => readPanes());
  const grids = useWorksheetGrids();
  const setPanes = (next: PanesState) => {
    setPanesState(next);
    savePanes(next);
  };
  const ids = paneIds(openId, panes);
  /** Save the four squares' worksheet ids (square 1 = `sk-worksheet-open`) plus any other change. */
  const setIds = (next: string[], extra: Partial<PanesState> = {}) => {
    setOpenIdState(next[0]);
    writeSaved("sk-worksheet-open", next[0]);
    setPanes({ ...panes, ...extra, more: [next[1] || "", next[2] || "", next[3] || ""] });
  };
  const live = (id: string) => (id && store[id] && !store[id].gone ? id : "");
  const active = Math.min(panes.active, panes.layout - 1);

  // A task or project's "Open ↗" (lib/worksheets.ts openWorksheet) puts the worksheet in the square you're working in.
  const latest = useRef({ ids, panes, active });
  useEffect(() => {
    latest.current = { ids, panes, active };
  });
  useEffect(() => {
    const on = (e: Event) => {
      const id = String((e as CustomEvent).detail || "");
      const { ids: now, panes: p, active: a } = latest.current;
      const next = placeIn(now, a, id, p.layout);
      setOpenIdState(next[0]);
      writeSaved("sk-worksheet-open", next[0]);
      const more: PanesState["more"] = [next[1], next[2], next[3]];
      setPanesState({ ...p, more });
      savePanes({ ...p, more });
    };
    window.addEventListener(OPEN_WORKSHEET_EVENT, on);
    return () => window.removeEventListener(OPEN_WORKSHEET_EVENT, on);
  }, []);
  const [q, setQ] = useState("");
  // The saved-sheets list sits on the right and folds to a slim rail (remembered on this device).
  const [folded, setFoldedState] = useState<boolean>(() => readSaved<boolean>("sk-worksheet-folded", false));
  const setFolded = (v: boolean) => {
    setFoldedState(v);
    writeSaved("sk-worksheet-folded", v);
  };
  const shownGrids = q.trim() ? grids.filter((g) => (g.title || "Untitled grid").toLowerCase().includes(q.trim().toLowerCase())) : grids;
  const shown = q.trim() ? sheets.filter((s) => `${s.title} ${plainOf(s.html)} ${sheetText(s.sheet)}`.toLowerCase().includes(q.trim().toLowerCase())) : sheets;
  // Pop-outs: which square is picking a worksheet / a colour.
  const [picking, setPicking] = useState<number | null>(null);
  const [tinting, setTinting] = useState<number | null>(null);
  // Where the shared toolbar goes when more than one square shows (the active square's toolbar portals in).
  const [dock, setDock] = useState<HTMLDivElement | null>(null);

  const openIn = (square: number, id: string) => setIds(placeIn(ids, square, id, panes.layout), { active: square });
  const create = (square = active) => openIn(square, newWorksheet(""));
  const clearSquare = (square: number) => {
    const next = [...ids];
    next[square] = "";
    setIds(next, { active: square });
  };
  const remove = (id: string, title: string) => {
    if (!window.confirm(`Delete “${title || "Untitled worksheet"}”? This can't be undone.`)) return;
    deleteWorksheet(id);
    if (ids.includes(id)) setIds(ids.map((x) => (x === id ? "" : x)));
  };
  const changeLayout = (n: PaneLayout) => {
    if (n === panes.layout) return;
    // One worksheet → split or square: a fresh grid, the other squares empty (saved grids reopen from the list).
    // Back to one: you leave the grid (a saved one stays in the list as it was).
    const { ids: next, state } = panes.layout === 1 ? freshGrid(ids[0], panes, n) : relayout(ids, { ...panes, active }, n, (id) => Boolean(live(id)));
    setIds(next, n === 1 ? { ...state, grid: undefined } : state);
  };
  // Saved grids: open one, save the one on screen, start a new empty one, rename, delete.
  const curGrid = panes.layout > 1 && panes.grid ? grids.find((g) => g.id === panes.grid) : undefined;
  const openGrid = (g: WorksheetGrid) => setIds([...g.ids], { layout: g.layout, tints: [...g.tints] as PanesState["tints"], active: 0, grid: g.id });
  const [naming, setNaming] = useState(false);
  const saveAsGrid = (title: string) => {
    const layout = panes.layout === 2 ? 2 : 4;
    const id = newGrid(title.trim() || gridName([]), layout, ids, panes.tints);
    setPanes({ ...panes, grid: id });
    setNaming(false);
  };
  const blankGrid = () => setIds(["", "", "", ""], { active: 0, grid: undefined });
  const removeGrid = (g: WorksheetGrid) => {
    if (!window.confirm(`Delete the grid “${g.title || "Untitled grid"}”? Its worksheets stay saved.`)) return;
    deleteGrid(g.id);
    if (panes.grid === g.id) setPanes({ ...panes, grid: undefined });
  };
  // A saved grid keeps saving as its squares, layout or colours change (saveGrid skips it when nothing changed).
  const gridShapeKey = JSON.stringify([curGrid?.id || "", panes.layout, ids, panes.tints]);
  useEffect(() => {
    if (!curGrid || panes.layout === 1) return;
    saveGrid(curGrid.id, { layout: panes.layout === 2 ? 2 : 4, ids: [ids[0] || "", ids[1] || "", ids[2] || "", ids[3] || ""], tints: panes.tints });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gridShapeKey]);
  const [gridsFolded, setGridsFoldedState] = useState<boolean>(() => readSaved<boolean>("sk-worksheet-grids-folded", false));
  const setGridsFolded = (v: boolean) => {
    setGridsFoldedState(v);
    writeSaved("sk-worksheet-grids-folded", v);
  };
  const activate = (square: number) => square !== panes.active && setPanes({ ...panes, active: square });
  const setTint = (square: number, mode: "night" | "day", tintId: string) => {
    const tints = [...panes.tints] as PanesState["tints"];
    tints[square] = { ...tints[square], [mode]: tintId || undefined };
    setPanes({ ...panes, tints });
  };
  const multi = panes.layout > 1;
  const zoom = panes.zoom ?? 1;
  const visible = ids.slice(0, panes.layout).map(live);
  const activeSheet = visible[active] ? store[visible[active]] : undefined;

  return (
    <div className={`sk-ws${folded ? " is-folded" : ""}`}>
      {folded ? (
        <aside className="sk-ws-side is-rail" aria-label="Worksheets">
          <button type="button" className="sk-btn is-small is-icon is-quiet" title="Show worksheets" aria-label="Show worksheets" aria-expanded={false} onClick={() => setFolded(false)}>‹</button>
          <button type="button" className="sk-btn is-small is-icon" title="New worksheet" aria-label="New worksheet" onClick={() => create()}><Icon name="plus" size={14} /></button>
          <LayoutSwitch layout={panes.layout} onLayout={changeLayout} rail />
          <small>{sheets.length}</small>
        </aside>
      ) : (
      <aside className="sk-ws-side" aria-label="Worksheets">
        <div className="sk-ws-sidehead">
          <b>Worksheets · {sheets.length}</b>
          <button type="button" className="sk-btn is-small is-icon is-quiet" title="Hide the list" aria-label="Hide worksheets" aria-expanded onClick={() => setFolded(true)}>›</button>
        </div>
        <LayoutSwitch layout={panes.layout} onLayout={changeLayout} />
        <button type="button" className="sk-btn is-small sk-ws-new" onClick={() => create()}>
          <Icon name="plus" size={14} /> New worksheet
        </button>
        {multi ? <small className="sk-ws-into">Opens in square {active + 1}</small> : null}
        <input type="search" className="sk-ws-find" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search worksheets and grids" aria-label="Search worksheets and grids" />
        {grids.length ? (
          <section className={`sk-ws-grids${gridsFolded ? " is-folded" : ""}`} aria-label="Saved grids">
            <button type="button" className="sk-ws-gridshead" aria-expanded={!gridsFolded} onClick={() => setGridsFolded(!gridsFolded)}>
              <span className="sk-ws-fold" aria-hidden="true">›</span>
              <b>Grids · {grids.length}</b>
              <small>Saved splits and squares</small>
            </button>
            {gridsFolded ? null : (
              <ul className="sk-ws-list sk-ws-gridlist">
                {shownGrids.map((g) => {
                  const inside = g.ids.slice(0, g.layout).filter((x) => x && store[x] && !store[x].gone);
                  return (
                    <li key={g.id} className={curGrid?.id === g.id ? "is-on" : ""}>
                      <button type="button" className="sk-ws-open" onClick={() => openGrid(g)} aria-current={curGrid?.id === g.id}>
                        <b><span className={`sk-ws-glyph is-${g.layout}`} aria-hidden="true">{Array.from({ length: g.layout }, (_, i) => <i key={i} />)}</span>{g.title || "Untitled grid"}</b>
                        <small>{g.layout === 2 ? "Split" : "Square"} · {inside.length ? inside.map((x) => store[x].title || "Untitled").join(", ").slice(0, 60) : "No worksheets yet"} · {fmtWhen(g.at)}</small>
                      </button>
                      <button type="button" className="sk-btn is-small is-icon is-quiet" aria-label={`Delete grid ${g.title || "Untitled grid"}`} title="Delete grid (its worksheets stay saved)" onClick={() => removeGrid(g)}>
                        <Icon name="close" size={13} />
                      </button>
                    </li>
                  );
                })}
                {!shownGrids.length ? <li className="sk-ws-empty">No grids match.</li> : null}
              </ul>
            )}
          </section>
        ) : null}
        <ul className="sk-ws-list">
          {shown.map((s) => {
            const at = visible.indexOf(s.id);
            return (
            <li key={s.id} className={at === active ? "is-on" : at >= 0 ? "is-shown" : ""}>
              <button type="button" className="sk-ws-open" onClick={() => openIn(active, s.id)} aria-current={at === active}>
                <b>{multi && at >= 0 ? <span className="sk-ws-sq">{at + 1}</span> : null}{s.title || "Untitled worksheet"}</b>
                <small>{fmtWhen(s.at)} · {plainOf(s.html).slice(0, 60) || (sheetText(s.sheet) ? `Sheet · ${sheetText(s.sheet).slice(0, 50)}` : "Empty")}</small>
              </button>
              <button type="button" className="sk-btn is-small is-icon is-quiet" aria-label={`Delete ${s.title || "Untitled worksheet"}`} title="Delete" onClick={() => remove(s.id, s.title)}>
                <Icon name="close" size={13} />
              </button>
            </li>
            );
          })}
          {!shown.length ? <li className="sk-ws-empty">{q ? "No worksheets match." : "No worksheets yet."}</li> : null}
        </ul>
      </aside>
      )}
      <div className="sk-ws-main">
        {multi ? (
          <GridBar
            key={curGrid?.id || "unsaved"}
            grid={curGrid}
            layout={panes.layout}
            filled={visible.filter(Boolean).length}
            onSave={() => setNaming(true)}
            onRename={(title) => curGrid && saveGrid(curGrid.id, { title })}
            onBlank={blankGrid}
          />
        ) : null}
        {multi ? (
          <div className="sk-ws-dock">
            <span className="sk-ws-dockchip" style={squareVars(panes.tints[active])}>
              <span className="sk-ws-sq">{active + 1}</span>
              {activeSheet ? activeSheet.title || "Untitled worksheet" : "Empty square"}
            </span>
            <div ref={setDock} className="sk-ws-dockbar" />
            {!activeSheet ? <small className="sk-ws-dockhint">Pick a worksheet for this square to see its tools.</small> : null}
            <span className="sk-ws-zoom" role="group" aria-label="Text zoom">
              <button type="button" title="Zoom out: smaller text, more of it in each box" aria-label="Zoom out" disabled={zoom <= ZOOMS[0]} onClick={() => setPanes({ ...panes, zoom: zoomStep(zoom, -1) })}>−</button>
              <output title="Back to 100%" onClick={() => setPanes({ ...panes, zoom: 1 })}>{Math.round(zoom * 100)}%</output>
              <button type="button" title="Zoom in: bigger text" aria-label="Zoom in" disabled={zoom >= ZOOMS[ZOOMS.length - 1]} onClick={() => setPanes({ ...panes, zoom: zoomStep(zoom, 1) })}>+</button>
            </span>
          </div>
        ) : null}
        <div className={`sk-ws-grid is-${panes.layout}`} style={multi ? ({ "--ws-zoom": zoom } as CSSProperties) : undefined}>
          {visible.map((id, i) => {
            const cur = id ? store[id] : undefined;
            const t = panes.tints[i];
            const tools = (
              <span className="sk-ws-ptools">
                <button type="button" className="sk-ws-tintbtn" style={squareVars(t)} title="Square colour" aria-label={`Colour for square ${i + 1}`} onClick={() => setTinting(i)} />
                {multi ? (
                  <>
                    <button type="button" className="sk-ws-pbtn" title="Show another worksheet here" aria-label={`Change the worksheet in square ${i + 1}`} onClick={() => setPicking(i)}>⇄</button>
                    <button type="button" className="sk-ws-pbtn" title="Empty this square (the worksheet stays saved)" aria-label={`Empty square ${i + 1}`} onClick={() => clearSquare(i)}><Icon name="close" size={12} /></button>
                  </>
                ) : null}
              </span>
            );
            return (
              <div
                key={i}
                className={`sk-ws-pane${multi && i === active ? " is-active" : ""}${t.day ? " has-day" : ""}${t.night ? " has-night" : ""}`}
                style={squareVars(t)}
                onMouseDown={() => activate(i)}
                onFocusCapture={() => activate(i)}
              >
                {cur ? (
                  <Editor
                    key={cur.id}
                    id={cur.id}
                    title={cur.title}
                    html={cur.html}
                    sheet={cur.sheet}
                    view={cur.view}
                    at={cur.at}
                    mentions={mentions}
                    openMention={openMention}
                    bills={bills}
                    compact={multi}
                    dock={multi ? (i === active ? dock : null) : undefined}
                    tools={tools}
                  />
                ) : multi ? (
                  <div className="sk-ws-pempty">
                    <span className="sk-ws-pemptyhead"><span className="sk-ws-sq">{i + 1}</span>{tools}</span>
                    <p>Empty square</p>
                    <div>
                      <button type="button" className="sk-btn is-small" onClick={() => create(i)}><Icon name="plus" size={13} /> New worksheet</button>
                      <button type="button" className="sk-btn is-small is-quiet" onClick={() => setPicking(i)}>Open a saved one</button>
                    </div>
                  </div>
                ) : (
                  <div className="sk-ws-blank">
                    <p>Scratch space for working things out: notes, math, plans. Type @ to link a task, goal or money item.</p>
                    <div className="sk-ws-blankbtns">
                      <button type="button" className="sk-btn" onClick={() => create(0)}>
                        <Icon name="plus" size={14} /> New worksheet
                      </button>
                      {sheets.length ? <button type="button" className="sk-btn is-quiet" onClick={() => setPicking(0)}>Open a saved one</button> : null}
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
      {picking !== null ? (
        <WorksheetPicker
          square={picking}
          multi={multi}
          sheets={sheets}
          shownIn={visible}
          onPick={(id) => { openIn(picking, id); setPicking(null); }}
          onNew={() => { create(picking); setPicking(null); }}
          onClose={() => setPicking(null)}
        />
      ) : null}
      {naming ? (
        <SaveGridDialog
          layout={panes.layout}
          suggest={gridName(visible.map((id) => (id ? store[id]?.title || "" : "")))}
          onSave={saveAsGrid}
          onClose={() => setNaming(false)}
        />
      ) : null}
      {tinting !== null ? (
        <TintPicker square={tinting} multi={multi} tint={panes.tints[tinting]} onSet={(mode, tid) => setTint(tinting, mode, tid)} onClose={() => setTinting(null)} />
      ) : null}
    </div>
  );
}

/** The strip above a split or square: the grid's name (saved) or a Save grid button (unsaved), and New grid. */
function GridBar({ grid, layout, filled, onSave, onRename, onBlank }: {
  grid?: WorksheetGrid;
  layout: PaneLayout;
  filled: number;
  onSave: () => void;
  onRename: (title: string) => void;
  onBlank: () => void;
}) {
  const [name, setName] = useState(grid?.title || "");
  return (
    <div className={`sk-ws-gridbar${grid ? " is-saved" : ""}`}>
      <span className={`sk-ws-glyph is-${layout} sk-ws-gridmark`} aria-hidden="true">{Array.from({ length: layout }, (_, i) => <i key={i} />)}</span>
      {grid ? (
        <>
          <input
            className="sk-ws-gridname"
            value={name}
            placeholder="Untitled grid"
            aria-label="Grid name"
            onChange={(e) => setName(e.target.value)}
            onBlur={() => name.trim() !== grid.title && onRename(name.trim())}
            onKeyDown={(e) => e.key === "Enter" && (e.currentTarget as HTMLInputElement).blur()}
          />
          <small className="sk-ws-gridnote">Saved grid · keeps its worksheets and colours as you change them</small>
        </>
      ) : (
        <>
          <b className="sk-ws-gridtitle">Unsaved grid</b>
          <small className="sk-ws-gridnote">{filled ? `Save it to reopen these ${filled === 1 ? "worksheet" : `${filled} worksheets`} together later` : "Fill the squares, then save it to reopen them together"}</small>
          <button type="button" className="sk-btn is-small is-prominent" onClick={onSave}>Save grid</button>
        </>
      )}
      <button type="button" className="sk-btn is-small is-quiet" title="Start an empty grid (saved grids stay in the list)" onClick={onBlank}>
        <Icon name="plus" size={13} /> New grid
      </button>
    </div>
  );
}

/** Name a grid before saving it. */
function SaveGridDialog({ layout, suggest, onSave, onClose }: { layout: PaneLayout; suggest: string; onSave: (title: string) => void; onClose: () => void }) {
  const [name, setName] = useState(suggest);
  return (
    <Dialog label="Save this grid" onClose={onClose} className="sk-dir-pop sk-wsg-pop" backClassName="sk-dir-back">
      <header className="sk-dir-head">
        <span className="sk-dir-title"><span className={`sk-ws-glyph is-${layout} sk-ws-gridmark`} aria-hidden="true">{Array.from({ length: layout }, (_, i) => <i key={i} />)}</span>Save this grid</span>
        <span className="sk-dir-sum">{layout === 2 ? "Split" : "Square"}</span>
        <button type="button" className="sk-dir-x" onClick={onClose} aria-label="Close"><Icon name="close" size={13} /></button>
      </header>
      <form className="sk-wsg-body" onSubmit={(e) => { e.preventDefault(); onSave(name); }}>
        <label>
          <small>Grid name</small>
          <input data-autofocus className="sk-wsp-find" value={name} onChange={(e) => setName(e.target.value)} placeholder="Untitled grid" />
        </label>
        <p className="sk-wst-note">It keeps the worksheet in each square and each square’s colours. Open it again from Grids in the worksheet list.</p>
        <div className="sk-wsg-acts">
          <button type="button" className="sk-btn is-small is-quiet" onClick={onClose}>Cancel</button>
          <button type="submit" className="sk-btn is-small is-prominent">Save grid</button>
        </div>
      </form>
    </Dialog>
  );
}

/** CSS variables for a square's two backgrounds (night and day); the stylesheet picks the one for the current mode. */
function squareVars(t: PaneTint): CSSProperties {
  return { "--ws-night": tintOf(NIGHT_TINTS, t.night).color, "--ws-day": tintOf(DAY_TINTS, t.day).color } as CSSProperties;
}

const AGES: { id: string; label: string; test: (days: number) => boolean }[] = [
  { id: "today", label: "Today", test: (d) => d < 1 },
  { id: "week", label: "This week", test: (d) => d >= 1 && d < 7 },
  { id: "month", label: "This month", test: (d) => d >= 7 && d < 31 },
  { id: "older", label: "Older", test: (d) => d >= 31 },
];
const startOfToday = () => {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  return d.getTime();
};

/** Pick a worksheet for one square: chunks by when it was last edited (one open at a time), plus search and New. */
function WorksheetPicker({ square, multi, sheets, shownIn, onPick, onNew, onClose }: {
  square: number;
  multi: boolean;
  sheets: Worksheet[];
  shownIn: string[];
  onPick: (id: string) => void;
  onNew: () => void;
  onClose: () => void;
}) {
  const [find, setFind] = useState("");
  const groups = useMemo(() => {
    const t0 = startOfToday();
    const n = find.trim().toLowerCase();
    const hits = n ? sheets.filter((s) => `${s.title} ${plainOf(s.html)} ${sheetText(s.sheet)}`.toLowerCase().includes(n)) : sheets;
    return AGES.map((a) => ({ ...a, items: hits.filter((s) => a.test(Math.max(0, Math.ceil((t0 - new Date(s.at).getTime()) / 86_400_000)))) }));
  }, [sheets, find]);
  const firstFull = groups.find((g) => g.items.length)?.id || "today";
  const [open, setOpen] = useState<string>(firstFull);
  const searching = Boolean(find.trim());
  const openGroup = groups.find((g) => g.id === open)?.items.length ? open : firstFull;
  return (
    <Dialog label={multi ? `Worksheet for square ${square + 1}` : "Open a worksheet"} onClose={onClose} className="sk-dir-pop sk-wsp-pop" backClassName="sk-dir-back">
      <header className="sk-dir-head">
        <span className="sk-dir-title">{multi ? <span className="sk-ws-sq">{square + 1}</span> : null}{multi ? `Worksheet for square ${square + 1}` : "Open a worksheet"}</span>
        <span className="sk-dir-sum">{sheets.length} saved</span>
        <button type="button" className="sk-dir-x" onClick={onClose} aria-label="Close"><Icon name="close" size={13} /></button>
      </header>
      <div className="sk-wsp-body">
        <div className="sk-wsp-top">
          <button type="button" className="sk-wsp-new" onClick={onNew}><Icon name="plus" size={14} /> New worksheet</button>
          <input type="search" data-autofocus className="sk-wsp-find" value={find} onChange={(e) => setFind(e.target.value)} placeholder="Search worksheets" aria-label="Search worksheets" />
        </div>
        <div className="sk-wsp-chunks" role="tablist" aria-label="When it was last edited">
          {groups.map((g, i) => (
            <button
              key={g.id}
              type="button"
              role="tab"
              aria-selected={!searching && g.id === openGroup}
              className={`sk-wsp-chunk${!searching && g.id === openGroup ? " is-on" : ""}`}
              style={{ "--i": i } as CSSProperties}
              disabled={!g.items.length}
              onClick={() => setOpen(g.id)}
            >
              <b>{g.label}</b>
              <small>{g.items.length}</small>
            </button>
          ))}
        </div>
        <div className="sk-wsp-list">
          {(searching ? groups.filter((g) => g.items.length) : groups.filter((g) => g.id === openGroup)).map((g) => (
            <section key={g.id}>
              {searching ? <p className="sk-dir-sub">{g.label}</p> : null}
              <ul>
                {g.items.map((s) => {
                  const at = shownIn.indexOf(s.id);
                  return (
                    <li key={s.id}>
                      <button type="button" className={at === square ? "is-here" : ""} onClick={() => onPick(s.id)}>
                        <b>{s.title || "Untitled worksheet"}</b>
                        <small>{fmtWhen(s.at)} · {plainOf(s.html).slice(0, 70) || (sheetText(s.sheet) ? `Sheet · ${sheetText(s.sheet).slice(0, 50)}` : "Empty")}</small>
                        {multi && at >= 0 ? <em>{at === square ? "In this square" : `In square ${at + 1} · swaps`}</em> : null}
                      </button>
                    </li>
                  );
                })}
              </ul>
            </section>
          ))}
          {searching && !groups.some((g) => g.items.length) ? <p className="sk-wsp-none">No worksheets match “{find}”.</p> : null}
        </div>
      </div>
    </Dialog>
  );
}

/** A square's background: a Night chunk and a Day chunk, each kept separately; the current mode's chunk opens first. */
function TintPicker({ square, multi, tint, onSet, onClose }: { square: number; multi: boolean; tint: PaneTint; onSet: (mode: "night" | "day", id: string) => void; onClose: () => void }) {
  const [mode, setMode] = useState<"night" | "day">(() => (isNight() ? "night" : "day"));
  const now = isNight() ? "night" : "day";
  const list = mode === "night" ? NIGHT_TINTS : DAY_TINTS;
  const picked = tintOf(list, tint[mode]);
  return (
    <Dialog label={multi ? `Colour for square ${square + 1}` : "Worksheet colour"} onClose={onClose} className="sk-dir-pop sk-wst-pop" backClassName="sk-dir-back">
      <header className="sk-dir-head">
        <span className="sk-dir-title">{multi ? <span className="sk-ws-sq">{square + 1}</span> : null}{multi ? `Colour for square ${square + 1}` : "Worksheet colour"}</span>
        <span className="sk-dir-sum">Night and day are set separately</span>
        <button type="button" className="sk-dir-x" onClick={onClose} aria-label="Close"><Icon name="close" size={13} /></button>
      </header>
      <div className="sk-wst-body">
        <div className="sk-wsp-chunks is-two" role="tablist" aria-label="Night or day">
          {(now === "night" ? (["night", "day"] as const) : (["day", "night"] as const)).map((m, i) => (
            <button key={m} type="button" role="tab" aria-selected={mode === m} className={`sk-wsp-chunk${mode === m ? " is-on" : ""}`} style={{ "--i": i } as CSSProperties} onClick={() => setMode(m)}>
              <b>{m === "night" ? "☾ Night" : "☀ Day"}</b>
              <small>{tintOf(m === "night" ? NIGHT_TINTS : DAY_TINTS, tint[m]).name}{m === now ? " · showing now" : ""}</small>
            </button>
          ))}
        </div>
        <div className={`sk-wst-swatches is-${mode}`}>
          {list.map((t) => (
            <button key={t.id || "base"} type="button" className={t.id === picked.id ? "is-on" : ""} aria-pressed={t.id === picked.id} onClick={() => onSet(mode, t.id)}>
              <span style={{ background: t.color }} />
              <b>{t.name}</b>
            </button>
          ))}
        </div>
        <div className={`sk-wst-preview is-${mode}`} style={{ background: picked.color }} aria-hidden="true">
          <b>{picked.name}</b>
          <span>Saturday 26th: go back to Morgantown, party at night</span>
          <span>Sunday 27th: brunch and some other kind of event</span>
        </div>
        {mode !== now ? <p className="sk-wst-note">You’ll see this colour when Life Hub is in {mode} mode.</p> : null}
      </div>
    </Dialog>
  );
}

function Editor({ id, title, html, sheet, view: startView, at, mentions, openMention, bills, compact, dock, tools }: {
  id: string; title: string; html: string; sheet?: SheetData; view?: "notes" | "sheet"; at: string; mentions: MentionOpt[]; openMention: (key: string) => void;
  /** Overdue and paid bills, for the sheet's Overdue list */
  bills?: SheetBills;
  /** More than one square shows: smaller title, and the toolbar goes to the shared bar (`dock`) only while this square is active. */
  compact?: boolean;
  dock?: HTMLElement | null;
  /** The square's own buttons (colour, change, empty), shown beside the title. */
  tools?: ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const box = useRef<HTMLElement>(null);
  const timer = useRef<number | undefined>(undefined);
  const [name, setName] = useState(title);
  const [saved, setSaved] = useState(at);
  const [dirty, setDirty] = useState(false);
  const [, bump] = useState(0);
  // @ mention picker: the text typed after @, where to show it, which row is highlighted
  const [mq, setMq] = useState<{ text: string; x: number; y: number } | null>(null);
  const [mi, setMi] = useState(0);
  // Notes ⇄ Sheet: both stay mounted once opened, so flipping back finds each exactly as left.
  const [view, setView] = useState<"notes" | "sheet">(startView === "sheet" ? "sheet" : "notes");
  const [sheetSeen, setSheetSeen] = useState(view === "sheet");
  const [sheetStart] = useState<SheetData>(() => sheetOf(sheet));

  // Load once per sheet; after that the editor owns its DOM (re-rendering innerHTML would move the caret).
  useEffect(() => {
    if (ref.current) ref.current.innerHTML = cleanHtml(html);
    if (!title) box.current?.querySelector<HTMLInputElement>(".sk-ws-title")?.focus();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const flush = useCallback(() => {
    window.clearTimeout(timer.current);
    if (!ref.current) return;
    saveWorksheet(id, { html: cleanHtml(ref.current.innerHTML) });
    setSaved(new Date().toISOString());
    setDirty(false);
  }, [id]);
  const queue = () => {
    setDirty(true);
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(flush, 700);
  };
  useEffect(() => () => flush(), [flush]);
  const flip = () => {
    const next = view === "sheet" ? "notes" : "sheet";
    if (next === "sheet") {
      flush();
      setSheetSeen(true);
      setMq(null);
    }
    setView(next);
    saveWorksheet(id, { view: next });
    if (next === "notes") window.setTimeout(() => ref.current?.focus(), 0);
  };
  const flipBtn = (
    <button type="button" className={`sk-ws-flip${view === "sheet" ? " is-on" : ""}`} aria-pressed={view === "sheet"} title={view === "sheet" ? "Back to the notes" : "Open this worksheet's spreadsheet for math"} onClick={flip}>
      ▦ Sheet
    </button>
  );

  // The toolbar's menus (style, size, colors) take focus; keep the last selection in the page and put it back first.
  const lastRange = useRef<Range | null>(null);
  useEffect(() => {
    const keep = () => {
      const sel = window.getSelection();
      if (sel && sel.rangeCount && ref.current?.contains(sel.anchorNode)) lastRange.current = sel.getRangeAt(0).cloneRange();
    };
    document.addEventListener("selectionchange", keep);
    return () => document.removeEventListener("selectionchange", keep);
  }, []);
  const exec = (cmd: string, value?: string) => {
    ref.current?.focus();
    const sel = window.getSelection();
    if (lastRange.current && sel && !(sel.rangeCount && ref.current?.contains(sel.anchorNode))) {
      sel.removeAllRanges();
      sel.addRange(lastRange.current);
    }
    document.execCommand("styleWithCSS", false, cmd === "fontSize" ? "false" : "true");
    document.execCommand(cmd, false, value);
    queue();
    bump((n) => n + 1);
  };
  const on = (cmd: string) => {
    try {
      return document.queryCommandState(cmd);
    } catch {
      return false;
    }
  };

  const matches = useMemo(() => {
    if (!mq) return [];
    const n = mq.text.toLowerCase();
    return mentions.filter((m) => !n || `${m.label} ${m.sub || ""} ${m.group}`.toLowerCase().includes(n)).slice(0, 12);
  }, [mq, mentions]);

  /** The "@words" right before the caret, if the caret is in one. */
  const mentionAtCaret = () => {
    const sel = window.getSelection();
    if (!sel || !sel.rangeCount || !sel.isCollapsed) return null;
    const node = sel.anchorNode;
    if (!node || node.nodeType !== Node.TEXT_NODE || !ref.current?.contains(node)) return null;
    const before = (node.textContent || "").slice(0, sel.anchorOffset);
    const m = /(^|\s)@([^@\n]{0,40})$/.exec(before);
    if (!m) return null;
    return { node: node as Text, start: sel.anchorOffset - m[2].length - 1, end: sel.anchorOffset, text: m[2] };
  };
  const checkMention = () => {
    const hit = mentionAtCaret();
    if (!hit) return setMq(null);
    const r = window.getSelection()!.getRangeAt(0).getBoundingClientRect();
    const box = ref.current!.getBoundingClientRect();
    setMq({ text: hit.text, x: Math.max(0, r.left - box.left), y: r.bottom - box.top + 4 });
    setMi(0);
  };
  const pick = (o: MentionOpt) => {
    const hit = mentionAtCaret();
    if (!hit) return setMq(null);
    const range = document.createRange();
    range.setStart(hit.node, hit.start);
    range.setEnd(hit.node, hit.end);
    range.deleteContents();
    const chip = document.createElement("a");
    chip.className = "sk-ws-mention";
    chip.contentEditable = "false";
    chip.dataset.key = o.key;
    chip.title = `${o.group}${o.sub ? ` · ${o.sub}` : ""} — click to open`;
    chip.textContent = `@${o.label}`;
    const space = document.createTextNode(" ");
    range.insertNode(space);
    range.insertNode(chip);
    const sel = window.getSelection()!;
    const after = document.createRange();
    after.setStartAfter(space);
    after.collapse(true);
    sel.removeAllRanges();
    sel.addRange(after);
    setMq(null);
    queue();
  };

  const onKey = (e: ReactKeyboardEvent) => {
    if (mq && matches.length) {
      if (e.key === "ArrowDown") return e.preventDefault(), setMi((i) => (i + 1) % matches.length);
      if (e.key === "ArrowUp") return e.preventDefault(), setMi((i) => (i - 1 + matches.length) % matches.length);
      if (e.key === "Enter" || e.key === "Tab") return e.preventDefault(), pick(matches[mi]);
    }
    if (mq && e.key === "Escape") return e.preventDefault(), setMq(null);
    if (e.key === "Tab") {
      e.preventDefault();
      exec(e.shiftKey ? "outdent" : "indent");
    }
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "s") {
      e.preventDefault();
      flush();
    }
  };

  const block = (() => {
    try {
      return String(document.queryCommandValue("formatBlock") || "p").toUpperCase();
    } catch {
      return "P";
    }
  })();

  const bar = view === "notes" ? (
        <div className="sk-ws-bar" role="toolbar" aria-label="Formatting" onMouseDown={(e) => (e.target as HTMLElement).closest("button, summary") && e.preventDefault()}>
          <button type="button" title="Undo (⌘Z)" aria-label="Undo" onClick={() => exec("undo")}>↶</button>
          <button type="button" title="Redo (⇧⌘Z)" aria-label="Redo" onClick={() => exec("redo")}>↷</button>
          <i />
          <select aria-label="Paragraph style" value={BLOCKS.some(([v]) => v === block) ? block : "P"} onChange={(e) => exec("formatBlock", e.target.value)}>
            {BLOCKS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </select>
          <select aria-label="Text size" defaultValue="" onChange={(e) => { exec("fontSize", e.target.value); e.target.value = ""; }}>
            <option value="" disabled>Size</option>
            {SIZES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </select>
          <i />
          <button type="button" className={on("bold") ? "is-on" : ""} aria-pressed={on("bold")} title="Bold (⌘B)" aria-label="Bold" onClick={() => exec("bold")}><b>B</b></button>
          <button type="button" className={on("italic") ? "is-on" : ""} aria-pressed={on("italic")} title="Italic (⌘I)" aria-label="Italic" onClick={() => exec("italic")}><i style={{ fontStyle: "italic" }}>I</i></button>
          <button type="button" className={on("underline") ? "is-on" : ""} aria-pressed={on("underline")} title="Underline (⌘U)" aria-label="Underline" onClick={() => exec("underline")}><u>U</u></button>
          <button type="button" className={on("strikeThrough") ? "is-on" : ""} aria-pressed={on("strikeThrough")} title="Strikethrough" aria-label="Strikethrough" onClick={() => exec("strikeThrough")}><s>S</s></button>
          <i />
          <details className="sk-ws-pal">
            <summary title="Text color" aria-label="Text color"><span className="sk-ws-a">A</span></summary>
            <div>
              {COLORS.map((c) => <button key={c} type="button" style={{ background: c }} aria-label={`Text color ${c}`} onClick={(e) => { exec("foreColor", c); (e.currentTarget.closest("details") as HTMLDetailsElement).open = false; }} />)}
            </div>
          </details>
          <details className="sk-ws-pal">
            <summary title="Highlight" aria-label="Highlight color"><span className="sk-ws-hl">ab</span></summary>
            <div>
              {MARKS.map((c) => <button key={c} type="button" style={{ background: c === "transparent" ? "repeating-linear-gradient(45deg,#ccc 0 3px,#fff 3px 6px)" : c }} aria-label={c === "transparent" ? "No highlight" : `Highlight ${c}`} onClick={(e) => { exec("hiliteColor", c); (e.currentTarget.closest("details") as HTMLDetailsElement).open = false; }} />)}
            </div>
          </details>
          <i />
          <button type="button" className={on("insertUnorderedList") ? "is-on" : ""} title="Bulleted list" aria-label="Bulleted list" onClick={() => exec("insertUnorderedList")}>•≡</button>
          <button type="button" className={on("insertOrderedList") ? "is-on" : ""} title="Numbered list" aria-label="Numbered list" onClick={() => exec("insertOrderedList")}>1≡</button>
          <button type="button" title="Indent less (⇧Tab)" aria-label="Indent less" onClick={() => exec("outdent")}>⇤</button>
          <button type="button" title="Indent more (Tab)" aria-label="Indent more" onClick={() => exec("indent")}>⇥</button>
          <i />
          <button type="button" title="Align left" aria-label="Align left" onClick={() => exec("justifyLeft")}>⯇</button>
          <button type="button" title="Center" aria-label="Center" onClick={() => exec("justifyCenter")}>≡</button>
          <button type="button" title="Line" aria-label="Insert a line" onClick={() => exec("insertHorizontalRule")}>―</button>
          <button type="button" title="Clear formatting" aria-label="Clear formatting" onClick={() => exec("removeFormat")}>T̸</button>
          {flipBtn}
          <button type="button" className="sk-ws-at" title="Link a task, goal or money item" aria-label="Insert a link with @" onClick={() => { ref.current?.focus(); document.execCommand("insertText", false, "@"); checkMention(); }}>@ Link</button>
        </div>
  ) : null;

  return (
    <section ref={box} className={`sk-ws-doc${compact ? " is-compact" : ""}`}>
      <header className="sk-ws-head">
        <input
          className="sk-ws-title"
          value={name}
          placeholder="Untitled worksheet"
          aria-label="Worksheet title"
          maxLength={120}
          onChange={(e) => setName(e.target.value)}
          onBlur={() => name !== title && saveWorksheet(id, { title: name.trim() })}
          onKeyDown={(e) => e.key === "Enter" && (e.preventDefault(), saveWorksheet(id, { title: name.trim() }), ref.current?.focus())}
        />
        <small className="sk-ws-saved" aria-live="polite">{dirty ? "Saving…" : `Saved ${fmtWhen(saved)}`}</small>
        {tools}
      </header>
      {dock === undefined ? bar : dock && bar ? createPortal(bar, dock) : null}
      {sheetSeen ? (
        <div hidden={view !== "sheet"}>
          <SheetGrid data={sheetStart} tools={flipBtn} mentions={mentions} openMention={openMention} bills={bills} onChange={(d) => { saveWorksheet(id, { sheet: d }); setSaved(new Date().toISOString()); }} />
        </div>
      ) : null}
      <div className="sk-ws-page" hidden={view === "sheet"}>
        <div
          ref={ref}
          className="sk-ws-edit"
          contentEditable
          suppressContentEditableWarning
          role="textbox"
          aria-multiline="true"
          aria-label="Worksheet"
          data-placeholder="Start typing… Type @ to link a task, goal or money item."
          onInput={() => { queue(); checkMention(); }}
          onKeyDown={onKey}
          onKeyUp={(e) => { if (!["ArrowDown", "ArrowUp", "Enter", "Tab", "Escape"].includes(e.key)) checkMention(); bump((n) => n + 1); }}
          onMouseUp={() => bump((n) => n + 1)}
          onBlur={() => { flush(); window.setTimeout(() => setMq(null), 150); }}
          onPaste={(e) => {
            const h = e.clipboardData.getData("text/html");
            if (!h) return;
            e.preventDefault();
            document.execCommand("insertHTML", false, cleanHtml(h));
          }}
          onClick={(e) => {
            const chip = (e.target as HTMLElement).closest<HTMLElement>(".sk-ws-mention");
            if (chip?.dataset.key) openMention(chip.dataset.key);
          }}
        />
        {mq ? (
          <div className="sk-ws-pop" role="listbox" aria-label="Link to" style={{ left: mq.x, top: mq.y }}>
            {matches.length ? matches.map((m, i) => (
              <button key={m.key} type="button" role="option" aria-selected={i === mi} className={i === mi ? "is-on" : ""} onMouseDown={(e) => { e.preventDefault(); pick(m); }}>
                <b>{m.label}</b>
                <small>{m.group}{m.sub ? ` · ${m.sub}` : ""}</small>
              </button>
            )) : <p>No matches for “{mq.text}”</p>}
          </div>
        ) : null}
      </div>
    </section>
  );
}
