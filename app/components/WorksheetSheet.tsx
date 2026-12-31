"use client";

/**
 * Worksheet › Sheet view: a small spreadsheet grid beside the notes (same worksheet, toggled with the Sheet button).
 * Click or arrow to a cell, type to replace it, Enter/F2 or a second click to edit, "=" for a formula
 * (lib/sheetFormula.ts). Tab/Enter move on, Esc cancels, Delete clears, ⌘Z undoes, paste takes rows from a spreadsheet.
 * "@" in a cell opens the same link picker as the notes (money items first); a link is stored in the cell as
 * "@[label](key)" and shows as a chip that opens the item.
 * The Overdue button, or "@overdue" in a cell, fills in every overdue bill from the selected cell (lib/overdueFill.ts);
 * a cell that is just a bill link selects on a click and opens the bill on a double-click.
 */

import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ChangeEvent as ReactChangeEvent, type ClipboardEvent as ReactClipboardEvent, type KeyboardEvent as ReactKeyboardEvent, type MouseEvent as ReactMouseEvent, type PointerEvent as ReactPointerEvent, type ReactNode } from "react";
import type { MentionOpt } from "./Worksheet";
import { COL_W, MAX_COLS, MAX_COL_W, MAX_ROWS, MIN_COL_W, cellId, cleanFmt, type CellFmt, colName, evaluateSheet, mergeBoxes, type MergeBox, shown, toNumber, type SheetData } from "../../lib/sheetFormula";
import { billLinkKey, fillOverdue, isOverdueCommand, isPaidLink, overdueRows, type SheetBills } from "../../lib/overdueFill";

type At = { r: number; c: number };

const TEXT = ["#1f2328", "#d1242f", "#e16f24", "#bf8700", "#1a7f37", "#0969da", "#8250df", "#bf3989", "#6e7781", "#f6f8fa"];
const FILL = ["#fff3a3", "#ffd6a5", "#c9f2c7", "#bde0fe", "#ffc8dd", "#e5d4ff", "#ffcdc2", "#d9dde3"];
// A linked item inside a cell: @[Fios](money:bill:…)
const LINK_RE = /@\[([^\]\n]{1,120})\]\(([^)\s]{1,240})\)/g;
/** The cell's text with link tokens read as "@label" (copying, fitting a column). */
export const linkText = (t: string) => (t.includes("@[") ? t.replace(LINK_RE, "@$1") : t);
/** The "@words" just before the caret while editing a cell, if any. */
const atQuery = (v: string, caret: number) => {
  const m = /(^|[\s(,=+])@([^@[\]\n]{0,40})$/.exec(v.slice(0, caret));
  return m ? { start: caret - m[2].length - 1, text: m[2] } : null;
};
/** The picker row that fills in the overdue list instead of linking one item. */
const FILL_KEY = "fill:overdue";
const closePal = (e: ReactMouseEvent) => {
  const d = (e.currentTarget as HTMLElement).closest("details");
  if (d) d.open = false;
};

export function SheetGrid({ data, onChange, tools, mentions, openMention, bills }: { data: SheetData; onChange: (d: SheetData) => void; tools?: ReactNode; mentions?: MentionOpt[]; openMention?: (key: string) => void; bills?: SheetBills }) {
  const [sheet, setSheetState] = useState<SheetData>(data);
  // the latest grid, so a commit followed by a move in the same event doesn't work from a stale copy
  const cur = useRef<SheetData>(data);
  const setSheet = (d: SheetData) => {
    cur.current = d;
    setSheetState(d);
  };
  const [sel, setSelState] = useState<At>({ r: 0, c: 0 });
  // Selection: the active cell plus an anchor; Shift+arrows, Shift+click or dragging stretch it into a range.
  const [anchor, setAnchor] = useState<At>({ r: 0, c: 0 });
  const setSel = (at: At, extend = false) => {
    setSelState(at);
    if (!extend) setAnchor(at);
  };
  const dragging = useRef(false);
  useEffect(() => {
    const up = () => (dragging.current = false);
    window.addEventListener("mouseup", up);
    return () => window.removeEventListener("mouseup", up);
  }, []);
  const [edit, setEditState] = useState<string | null>(null);
  const editRef = useRef<string | null>(null);
  const setEdit = (v: string | null) => {
    editRef.current = v;
    setEditState(v);
  };
  // @ link picker: where the caret sits in the cell being edited, which row is highlighted, whether Esc hid it
  const [caret, setCaret] = useState<number | null>(null);
  const [mi, setMi] = useState(0);
  const [mqOff, setMqOff] = useState(false);
  const typed = (v: string, at: number | null) => {
    setEdit(v);
    setCaret(at);
    setMqOff(false);
    setMi(0);
  };
  const undo = useRef<SheetData[]>([]);
  const redo = useRef<SheetData[]>([]);
  const wrap = useRef<HTMLDivElement>(null);
  // Keys land in a hidden input while a cell is selected, so typing (keyboard, phone, IME or dictation) starts an edit.
  const catcher = useRef<HTMLInputElement>(null);
  const values = useMemo(() => evaluateSheet(sheet.cells), [sheet.cells]);
  const id = cellId(sel.r, sel.c);
  const raw = sheet.cells[id] ?? "";
  const box = { r0: Math.min(sel.r, anchor.r), r1: Math.max(sel.r, anchor.r), c0: Math.min(sel.c, anchor.c), c1: Math.max(sel.c, anchor.c) };
  const multi = box.r0 !== box.r1 || box.c0 !== box.c1;
  const inBox = (r: number, c: number) => r >= box.r0 && r <= box.r1 && c >= box.c0 && c <= box.c1;
  const boxIds = () => {
    const out: string[] = [];
    for (let r = box.r0; r <= box.r1; r++) for (let c = box.c0; c <= box.c1; c++) out.push(cellId(r, c));
    return out;
  };
  // Merged cells: the top-left cell spans the range, the others are hidden (their text is kept, like Sheets hides it)
  const merges = useMemo(() => mergeBoxes(sheet.merges), [sheet.merges]);
  const mergeOf = (r: number, c: number, list: MergeBox[] = merges) => list.find((m) => r >= m.r0 && r <= m.r1 && c >= m.c0 && c <= m.c1);
  const covered = (r: number, c: number, list?: MergeBox[]) => {
    const m = mergeOf(r, c, list);
    return !!m && (m.r0 !== r || m.c0 !== c);
  };
  const mergeHere = mergeOf(sel.r, sel.c);
  const toggleMerge = () => {
    const s = cur.current;
    const list = mergeBoxes(s.merges);
    const hit = (m: MergeBox) => !(m.r1 < box.r0 || m.r0 > box.r1 || m.c1 < box.c0 || m.c0 > box.c1);
    const keep = list.filter((m) => !hit(m));
    const ref = (m: MergeBox) => `${cellId(m.r0, m.c0)}:${cellId(m.r1, m.c1)}`;
    // a merged cell selected (or a range touching merges) → unmerge; a plain range → merge it
    const next = keep.length !== list.length && !(multi && !mergeHere) ? keep : multi ? [...keep, box] : keep;
    const out: SheetData = { ...s, merges: next.map(ref) };
    if (!next.length) delete out.merges;
    apply(out);
    setSel({ r: box.r0, c: box.c0 });
  };
  const mq = edit !== null && mentions?.length && !mqOff ? atQuery(edit, caret ?? edit.length) : null;
  const canFill = !!bills;
  const matches = useMemo(() => {
    if (!mq || !mentions) return [];
    const n = mq.text.toLowerCase();
    // "@over…" alone in a cell offers the whole overdue list first
    const fill: MentionOpt[] = canFill && mq.start === 0 && n.length >= 4 && "overdue".startsWith(n) ? [{ key: FILL_KEY, label: "Overdue list", sub: "every overdue bill, amount and date", group: "Fill in" }] : [];
    const hit = mentions.filter((m) => !n || `${m.label} ${m.sub || ""} ${m.group}`.toLowerCase().includes(n));
    // finance first: the sheet is for money math
    return [...fill, ...hit.filter((m) => m.group === "Money"), ...hit.filter((m) => m.group !== "Money")].slice(0, 12);
  }, [mq?.text, mentions, canFill]); // eslint-disable-line react-hooks/exhaustive-deps
  const openLink = (at: At, key: string) => {
    setSel(at);
    focusGrid();
    openMention?.(key);
  };
  const pickLink = (o: MentionOpt) => {
    const v = editRef.current;
    if (v === null || !mq) return;
    if (o.key === FILL_KEY) return fillOverdueHere();
    const at = caret ?? v.length;
    const token = `@[${o.label.replace(/[[\]\n]/g, " ").trim()}](${o.key}) `;
    typed(v.slice(0, mq.start) + token + v.slice(at), mq.start + token.length);
  };
  const secRef = useRef<HTMLElement>(null);
  /** The picker sits under the cell being edited (the cells clip their content, so it lives on the sheet). */
  const [popAt, setPopAt] = useState<{ left: number; top: number } | undefined>();
  const popOpen = !!mq;
  useLayoutEffect(() => {
    if (!popOpen) return;
    const cell = wrap.current?.querySelector(`[data-cell="${id}"]`)?.getBoundingClientRect();
    const base = secRef.current?.getBoundingClientRect();
    setPopAt(cell && base ? { left: Math.max(0, cell.left - base.left), top: cell.bottom - base.top + 2 } : undefined);
  }, [popOpen, id]);
  const fmtHere: CellFmt = sheet.fmt?.[id] ?? {};
  /** Sets (or with undefined, clears) format keys on every selected cell. */
  const setFmt = (patch: Partial<Record<keyof CellFmt, CellFmt[keyof CellFmt] | undefined>>) => {
    const s = cur.current;
    const fmt = { ...(s.fmt || {}) };
    for (const k of boxIds()) {
      const f = cleanFmt({ ...fmt[k], ...patch } as CellFmt);
      if (f) fmt[k] = f;
      else delete fmt[k];
    }
    apply({ ...s, fmt });
  };
  const toggle = (key: "b" | "i" | "s") => setFmt({ [key]: fmtHere[key] ? undefined : true });

  const apply = (next: SheetData) => {
    undo.current = [...undo.current.slice(-49), cur.current];
    redo.current = [];
    setSheet(next);
    onChange(next);
  };
  const setCells = (patch: Record<string, string>, grow?: Partial<SheetData>) => {
    const sheet = cur.current;
    const cells = { ...sheet.cells };
    let changed = false;
    for (const [k, v] of Object.entries(patch)) {
      if ((cells[k] ?? "") === v) continue;
      changed = true;
      if (v === "") delete cells[k];
      else cells[k] = v;
    }
    const rows = Math.max(sheet.rows, grow?.rows ?? 0);
    const cols = Math.max(sheet.cols, grow?.cols ?? 0);
    if (changed || rows !== sheet.rows || cols !== sheet.cols) apply({ ...sheet, rows, cols, cells });
  };
  /** Every overdue bill as rows from the selected cell (one undo step); an open edit is dropped, not saved. */
  const [note, setNote] = useState("");
  const fillOverdueHere = () => {
    setEdit(null);
    setCaret(null);
    focusGrid();
    if (!bills?.overdue) return setNote("Bills are still loading. Try again in a moment.");
    const rows = overdueRows(bills.overdue);
    if (!rows.length) return setNote("Nothing is overdue.");
    const at = { r: box.r0, c: box.c0 };
    const done = fillOverdue(cur.current, at, rows);
    if (!done) return setNote("The overdue list doesn’t fit here. Pick a cell higher up or further left.");
    apply(done.sheet);
    setSel(done.at);
    const blank = rows.filter((r) => r.amount === undefined).length;
    setNote(`${rows.length} overdue ${rows.length === 1 ? "bill" : "bills"} filled in at ${cellId(done.at.r, done.at.c)}${done.moved ? `, the first free spot below ${cellId(at.r, at.c)}` : ""}.${blank ? ` ${blank} ${blank === 1 ? "has" : "have"} no amount yet.` : ""} Double-click a name to open it.`);
  };
  // Column widths: drag the edge of a column letter (live while dragging, saved on release), double-click to fit.
  const [drag, setDrag] = useState<{ c: number; w: number } | null>(null);
  const widthOf = (c: number) => (drag?.c === c ? drag.w : (sheet.widths?.[c] ?? COL_W));
  const clampW = (w: number) => Math.min(MAX_COL_W, Math.max(MIN_COL_W, Math.round(w)));
  const setWidth = (c: number, w: number) => {
    const s = cur.current;
    const widths = { ...(s.widths || {}) };
    if (w === COL_W) delete widths[c];
    else widths[c] = w;
    if ((s.widths?.[c] ?? COL_W) !== w) apply({ ...s, widths });
  };
  const startResize = (c: number, e: ReactPointerEvent<HTMLSpanElement>) => {
    e.preventDefault();
    e.stopPropagation();
    const el = e.currentTarget;
    const x0 = e.clientX;
    const w0 = widthOf(c);
    let w = w0;
    el.setPointerCapture(e.pointerId);
    const onMove = (ev: PointerEvent) => {
      w = clampW(w0 + ev.clientX - x0);
      setDrag({ c, w });
    };
    const onUp = () => {
      el.removeEventListener("pointermove", onMove);
      el.removeEventListener("pointerup", onUp);
      el.removeEventListener("pointercancel", onUp);
      setDrag(null);
      setWidth(c, w);
    };
    el.addEventListener("pointermove", onMove);
    el.addEventListener("pointerup", onUp);
    el.addEventListener("pointercancel", onUp);
  };
  const fitColumn = (c: number) => {
    const tds = wrap.current?.querySelectorAll<HTMLElement>(`td[data-col="${c}"]`);
    const ctx = document.createElement("canvas").getContext("2d");
    if (!tds?.length || !ctx) return;
    ctx.font = getComputedStyle(tds[0]).font;
    let max = 0;
    tds.forEach((td) => (max = Math.max(max, ctx.measureText(td.textContent || "").width + 14 * td.querySelectorAll(".sk-ws-mention").length)));
    setWidth(c, max ? clampW(max + 18) : COL_W);
  };

  const history = (back: boolean) => {
    const from = back ? undo.current : redo.current;
    const prev = from.pop();
    if (!prev) return;
    (back ? redo : undo).current.push(cur.current);
    setNote("");
    setSheet(prev);
    onChange(prev);
  };

  // last copy/cut from this sheet: the shown text that went to the clipboard + the raw cells (formulas) behind it
  const clip = useRef<{ text: string; raw: string[][] } | null>(null);
  const focusGrid = () => catcher.current?.focus({ preventScroll: true });
  const move = (dr: number, dc: number, extend = false) => {
    const { rows, cols } = cur.current;
    let r = Math.max(0, sel.r + dr);
    let c = Math.min(cols - 1, Math.max(0, sel.c + dc));
    // Enter / ↓ past the last row adds one
    if (r >= rows) {
      if (rows < MAX_ROWS) setCells({}, { rows: r + 1 });
      else r = rows - 1;
    }
    // step over the hidden cells of a merge (landing on its top-left cell when coming from below/right)
    const list = mergeBoxes(cur.current.merges);
    let guard = 0;
    while (covered(r, c, list) && guard++ < MAX_COLS + MAX_ROWS) {
      const m = mergeOf(r, c, list)!;
      if (dr < 0 || dc < 0) { r = dr < 0 ? m.r0 : r; c = dc < 0 ? m.c0 : c; if (!covered(r, c, list)) break; }
      const nr = dr > 0 ? m.r1 + 1 : r, nc = dc > 0 ? m.c1 + 1 : c;
      if (nr >= rows || nc >= cols || (nr === r && nc === c)) { r = m.r0; c = m.c0; break; }
      r = nr; c = nc;
    }
    setSel({ r, c }, extend);
  };
  useEffect(() => {
    wrap.current?.querySelector(`[data-cell="${id}"]`)?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [id]);

  const startEdit = (initial?: string) => typed(initial ?? raw, null);
  const commit = () => {
    const v = editRef.current;
    if (v === null) return;
    setEdit(null);
    setCaret(null);
    setCells({ [id]: v.trim() === "" ? "" : v });
  };
  const cancel = () => {
    setEdit(null);
    setCaret(null);
    focusGrid();
  };

  /** Remember the selected cells (shown text for the clipboard + raw formulas for pasting back here). */
  const grab = () => {
    const text: string[] = [];
    const raw: string[][] = [];
    for (let r = box.r0; r <= box.r1; r++) {
      const line: string[] = [];
      const shownLine: string[] = [];
      for (let c = box.c0; c <= box.c1; c++) {
        const v = sheet.cells[cellId(r, c)] ?? "";
        line.push(v);
        shownLine.push(linkText(shown(v, values[cellId(r, c)])));
      }
      raw.push(line);
      text.push(shownLine.join("\t"));
    }
    clip.current = { text: text.join("\n"), raw };
    return clip.current.text;
  };
  const onGridKey = (e: ReactKeyboardEvent<HTMLInputElement>) => {
    // typed faster than the cell's editor opened: treat Enter/Tab/Esc as the editor would
    if (editRef.current !== null) return onEditKey(e);
    const mod = e.metaKey || e.ctrlKey;
    if (mod && e.key.toLowerCase() === "z") return e.preventDefault(), history(!e.shiftKey);
    if (mod && e.key.toLowerCase() === "y") return e.preventDefault(), history(false);
    if (mod && !e.shiftKey && (e.key.toLowerCase() === "b" || e.key.toLowerCase() === "i")) return e.preventDefault(), toggle(e.key.toLowerCase() as "b" | "i");
    if (mod && !e.shiftKey && (e.key.toLowerCase() === "c" || e.key.toLowerCase() === "x")) {
      // the catcher is empty, so browsers may skip their own copy/cut: write the clipboard ourselves
      e.preventDefault();
      const text = grab();
      void navigator.clipboard?.writeText(text).catch(() => undefined);
      if (e.key.toLowerCase() === "x") setCells(Object.fromEntries(boxIds().map((x) => [x, ""])));
      return;
    }
    if (mod || e.altKey) return;
    const k = e.key;
    if (k === "ArrowUp") return e.preventDefault(), move(-1, 0, e.shiftKey);
    if (k === "ArrowDown") return e.preventDefault(), move(1, 0, e.shiftKey);
    if (k === "ArrowLeft") return e.preventDefault(), move(0, -1, e.shiftKey);
    if (k === "ArrowRight") return e.preventDefault(), move(0, 1, e.shiftKey);
    if (k === "Tab") return e.preventDefault(), move(0, e.shiftKey ? -1 : 1);
    if (k === "Enter") return e.preventDefault(), e.shiftKey ? move(-1, 0) : startEdit();
    if (k === "F2") return e.preventDefault(), startEdit();
    if (k === "Backspace" || k === "Delete") return e.preventDefault(), setCells(Object.fromEntries(boxIds().map((x) => [x, ""])));
    if (k === "Escape" && multi) return e.preventDefault(), setSel(sel);
    // printable keys fall through into the catcher input → onCatch starts the edit
  };
  const onCatch = (e: ReactChangeEvent<HTMLInputElement>) => {
    const v = e.target.value;
    e.target.value = "";
    if (!v) return;
    typed(editRef.current === null ? v : editRef.current + v, null);
  };
  const onEditKey = (e: ReactKeyboardEvent<HTMLInputElement>, fromBar = false) => {
    const k = e.key;
    if (mq && matches.length) {
      if (k === "ArrowDown") return e.preventDefault(), setMi((i) => (i + 1) % matches.length);
      if (k === "ArrowUp") return e.preventDefault(), setMi((i) => (i - 1 + matches.length) % matches.length);
      if (k === "Enter" || k === "Tab") return e.preventDefault(), pickLink(matches[Math.min(mi, matches.length - 1)]);
    }
    if (bills && (k === "Enter" || k === "Tab") && isOverdueCommand(editRef.current ?? "")) return e.preventDefault(), fillOverdueHere();
    if (mq && k === "Escape") return e.preventDefault(), setMqOff(true);
    if (k === "Escape") return e.preventDefault(), cancel();
    if (k === "Enter" || k === "Tab" || (!fromBar && (k === "ArrowUp" || k === "ArrowDown"))) {
      e.preventDefault();
      commit();
      if (k === "Tab") move(0, e.shiftKey ? -1 : 1);
      else move(k === "ArrowUp" || (k === "Enter" && e.shiftKey) ? -1 : 1, 0);
      focusGrid();
    }
  };

  // While typing a formula, clicking another cell drops its name in (after an operator, "(", "," or ":").
  const pickCell = (at: At, e: ReactMouseEvent) => {
    const v = editRef.current;
    const here = at.r === sel.r && at.c === sel.c;
    if (v !== null && v.startsWith("=") && /[=+\-*/^&(,:<>]\s*$/.test(v) && !here) {
      e.preventDefault();
      typed(v + cellId(at.r, at.c), null);
      return;
    }
    if (v !== null && !here) commit();
    else if (v !== null) return;
    e.preventDefault();
    if (e.shiftKey) return setSel(at, true), focusGrid();
    // a bill link waits for the double-click that opens it (Enter or the fx bar edits it)
    if (here && v === null && !multi && !(openMention && billLinkKey(raw))) return startEdit();
    setSel(at);
    dragging.current = true;
    focusGrid();
  };

  const onPaste = (e: ReactClipboardEvent) => {
    if (e.target !== catcher.current) return;
    const text = e.clipboardData.getData("text/plain");
    if (!text) return;
    e.preventDefault();
    // copied or cut from this sheet: paste what the cells hold (formulas), not just what they showed
    const mine = clip.current && clip.current.text === text ? clip.current.raw : null;
    const lines = mine ? mine.map((l) => l.join("\t")) : text.replace(/\r/g, "").replace(/\n$/, "").split("\n");
    const patch: Record<string, string> = {};
    let maxC = 0;
    const sel = { r: box.r0, c: box.c0 };
    lines.forEach((line, i) =>
      (mine ? mine[i] : line.split("\t")).forEach((v, j) => {
        if (sel.r + i < MAX_ROWS && sel.c + j < MAX_COLS) patch[cellId(sel.r + i, sel.c + j)] = mine ? v : v.trim();
        maxC = Math.max(maxC, j);
      }),
    );
    setCells(patch, { rows: Math.min(MAX_ROWS, sel.r + lines.length), cols: Math.min(MAX_COLS, sel.c + maxC + 1) });
  };
  const onCopy = (e: ReactClipboardEvent) => {
    if (e.target !== catcher.current) return;
    e.preventDefault();
    const out: string[] = [];
    for (let r = box.r0; r <= box.r1; r++) {
      const line: string[] = [];
      for (let c = box.c0; c <= box.c1; c++) line.push(linkText(shown(sheet.cells[cellId(r, c)] ?? "", values[cellId(r, c)])));
      out.push(line.join("\t"));
    }
    e.clipboardData.setData("text/plain", out.join("\n"));
    grab();
  };
  const onCut = (e: ReactClipboardEvent) => {
    if (e.target !== catcher.current) return;
    onCopy(e);
    setCells(Object.fromEntries(boxIds().map((x) => [x, ""])));
  };

  const rows = Array.from({ length: sheet.rows }, (_, r) => r);
  const cols = Array.from({ length: sheet.cols }, (_, c) => c);

  return (
    <section ref={secRef} className="sk-wsg" aria-label="Sheet" onPaste={onPaste} onCopy={onCopy}>
      <input ref={catcher} className="sk-wsg-catch" aria-label={`Cell ${id}${raw ? `: ${raw}` : ", empty"}. Type to replace, Enter to edit, arrows to move.`} autoComplete="off" autoCapitalize="off" spellCheck={false} onKeyDown={onGridKey} onChange={onCatch} onCut={onCut} />
      <div className="sk-ws-bar sk-wsg-tools" role="toolbar" aria-label="Cell format" onMouseDown={(e) => (e.target as HTMLElement).closest("button, summary") && e.preventDefault()}>
        <button type="button" title="Undo (⌘Z)" aria-label="Undo" onClick={() => history(true)}>↶</button>
        <button type="button" title="Redo (⇧⌘Z)" aria-label="Redo" onClick={() => history(false)}>↷</button>
        <i />
        <button type="button" className={fmtHere.b ? "is-on" : ""} aria-pressed={!!fmtHere.b} title="Bold (⌘B)" aria-label="Bold" onClick={() => toggle("b")}><b>B</b></button>
        <button type="button" className={fmtHere.i ? "is-on" : ""} aria-pressed={!!fmtHere.i} title="Italic (⌘I)" aria-label="Italic" onClick={() => toggle("i")}><i style={{ fontStyle: "italic" }}>I</i></button>
        <button type="button" className={fmtHere.s ? "is-on" : ""} aria-pressed={!!fmtHere.s} title="Strikethrough" aria-label="Strikethrough" onClick={() => toggle("s")}><s>S</s></button>
        <i />
        <details className="sk-ws-pal">
          <summary title="Text color" aria-label="Text color"><span className="sk-ws-a" style={fmtHere.fg ? { borderBottomColor: fmtHere.fg } : undefined}>A</span></summary>
          <div>
            {TEXT.map((c) => <button key={c} type="button" style={{ background: c }} aria-label={`Text color ${c}`} onClick={(e) => (setFmt({ fg: c }), closePal(e))} />)}
            <button type="button" className="sk-wsg-none" aria-label="Default text color" title="Default" onClick={(e) => (setFmt({ fg: undefined }), closePal(e))} />
          </div>
        </details>
        <details className="sk-ws-pal">
          <summary title="Highlight (fill)" aria-label="Highlight color"><span className="sk-ws-hl" style={fmtHere.bg ? { background: fmtHere.bg } : undefined}>ab</span></summary>
          <div>
            {FILL.map((c) => <button key={c} type="button" style={{ background: c }} aria-label={`Highlight ${c}`} onClick={(e) => (setFmt({ bg: c }), closePal(e))} />)}
            <button type="button" className="sk-wsg-none" aria-label="No highlight" title="None" onClick={(e) => (setFmt({ bg: undefined }), closePal(e))} />
          </div>
        </details>
        <i />
        {(["left", "center", "right"] as const).map((al) => (
          <button key={al} type="button" className={fmtHere.al === al ? "is-on" : ""} aria-pressed={fmtHere.al === al} title={`Align ${al}`} aria-label={`Align ${al}`} onClick={() => setFmt({ al: fmtHere.al === al ? undefined : al })}>
            {al === "left" ? "⯇" : al === "center" ? "≡" : "⯈"}
          </button>
        ))}
        <button type="button" title="Clear formatting" aria-label="Clear formatting" onClick={() => setFmt({ b: undefined, i: undefined, s: undefined, fg: undefined, bg: undefined, al: undefined })}>T̸</button>
        <button type="button" className={mergeHere ? "is-on" : ""} aria-pressed={!!mergeHere} disabled={!multi && !mergeHere} title={mergeHere ? "Unmerge cells" : "Merge the selected cells"} aria-label={mergeHere ? "Unmerge cells" : "Merge cells"} onClick={toggleMerge}>{mergeHere ? "Unmerge" : "Merge"}</button>
        <i />
        <button type="button" title="Add a row" disabled={sheet.rows >= MAX_ROWS} onClick={() => setCells({}, { rows: sheet.rows + 1 })}>+ Row</button>
        <button type="button" title="Add a column" disabled={sheet.cols >= MAX_COLS} onClick={() => setCells({}, { cols: sheet.cols + 1 })}>+ Col</button>
        {bills ? <button type="button" title="Fill in every overdue bill from the selected cell: item, amount, date it was due (or type @overdue)" onClick={fillOverdueHere}>Overdue</button> : null}
        {tools}
      </div>
      <div className="sk-wsg-bar">
        <b className="sk-wsg-name" aria-label="Selected cell">{multi ? `${cellId(box.r0, box.c0)}:${cellId(box.r1, box.c1)}` : id}</b>
        <span className="sk-wsg-fxlabel" aria-hidden>fx</span>
        <input
          className="sk-wsg-fx"
          aria-label={`Contents of ${id}`}
          placeholder="Type a value, or = for a formula like =SUM(A1:A5)"
          value={edit ?? raw}
          onFocus={() => edit === null && startEdit()}
          onChange={(e) => typed(e.target.value, e.target.selectionStart)}
          onSelect={(e) => setCaret(e.currentTarget.selectionStart)}
          onKeyDown={(e) => onEditKey(e, true)}
          onBlur={commit}
        />
      </div>
      <div className="sk-wsg-wrap" ref={wrap} role="grid" aria-label="Sheet cells" aria-rowcount={sheet.rows} aria-colcount={sheet.cols} >
        <table className="sk-wsg-table" style={{ width: 38 + cols.reduce((s, c) => s + widthOf(c), 0) }}>
          <colgroup>
            <col style={{ width: 38 }} />
            {cols.map((c) => <col key={c} style={{ width: widthOf(c) }} />)}
          </colgroup>
          <thead>
            <tr>
              <th className="sk-wsg-corner" aria-hidden />
              {cols.map((c) => (
                <th key={c} scope="col" className={c >= box.c0 && c <= box.c1 ? "is-on" : ""}>
                  {colName(c)}
                  <span
                    className={`sk-wsg-rs${drag?.c === c ? " is-on" : ""}`}
                    role="separator"
                    aria-orientation="vertical"
                    aria-label={`Column ${colName(c)} width`}
                    aria-valuenow={widthOf(c)}
                    aria-valuemin={MIN_COL_W}
                    aria-valuemax={MAX_COL_W}
                    tabIndex={0}
                    title="Drag to resize · double-click to fit"
                    onPointerDown={(e) => startResize(c, e)}
                    onDoubleClick={() => fitColumn(c)}
                    onKeyDown={(e) => {
                      if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
                      e.preventDefault();
                      setWidth(c, clampW(widthOf(c) + (e.key === "ArrowLeft" ? -8 : 8)));
                    }}
                  />
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r}>
                <th scope="row" className={r >= box.r0 && r <= box.r1 ? "is-on" : ""}>{r + 1}</th>
                {cols.map((c) => {
                  if (covered(r, c)) return null;
                  const span = mergeOf(r, c);
                  const k = cellId(r, c);
                  const cellRaw = sheet.cells[k] ?? "";
                  const out = shown(cellRaw, values[k]);
                  const on = r === sel.r && c === sel.c;
                  const v = values[k];
                  const isNum = typeof v === "number" || (cellRaw !== "" && !cellRaw.startsWith("=") && toNumber(cellRaw) !== null);
                  const isErr = cellRaw.startsWith("=") && out.startsWith("#");
                  const billKey = openMention ? billLinkKey(cellRaw) : null;
                  const f = sheet.fmt?.[k];
                  const style = f
                    ? {
                        fontWeight: f.b ? 700 : undefined,
                        fontStyle: f.i ? "italic" : undefined,
                        textDecoration: f.s ? "line-through" : undefined,
                        background: f.bg,
                        // pastel fills keep dark text so they read in dark mode too
                        color: f.fg ?? (f.bg ? "#1f2328" : undefined),
                        textAlign: f.al,
                      }
                    : undefined;
                  return (
                    <td
                      key={c}
                      data-cell={k}
                      data-col={c}
                      rowSpan={span ? span.r1 - span.r0 + 1 : undefined}
                      colSpan={span ? span.c1 - span.c0 + 1 : undefined}
                      role="gridcell"
                      aria-selected={inBox(r, c)}
                      title={cellRaw.startsWith("=") ? `${cellRaw} → ${out}` : undefined}
                      className={`${on ? "is-on" : ""}${multi && inBox(r, c) ? " is-in" : ""}${isNum ? " is-num" : ""}${isErr ? " is-err" : ""}`}
                      style={style}
                      onMouseDown={(e) => pickCell({ r, c }, e)}
                      onMouseEnter={(e) => dragging.current && e.buttons === 1 && edit === null && setSel({ r, c }, true)}
                      onDoubleClick={() => (billKey && edit === null ? openLink({ r, c }, billKey) : on && edit === null && startEdit())}
                    >
                      {on && edit !== null ? (
                        <input
                          className="sk-wsg-in"
                          autoFocus
                          aria-label={`Edit ${k}`}
                          value={edit}
                          onChange={(e) => typed(e.target.value, e.target.selectionStart)}
                          onSelect={(e) => setCaret(e.currentTarget.selectionStart)}
                          onKeyDown={(e) => onEditKey(e)}
                          onBlur={(e) => {
                            // moving into the fx bar keeps the edit going
                            if ((e.relatedTarget as HTMLElement | null)?.classList.contains("sk-wsg-fx")) return;
                            commit();
                          }}
                        />
                      ) : out.includes("@[") ? (
                        <CellLinks text={out} dbl={!!billKey} paid={(key) => isPaidLink(key, bills)} onOpen={(key) => openLink({ r, c }, key)} />
                      ) : (
                        out
                      )}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {mq ? (
        <div className="sk-ws-pop sk-wsg-pop" role="listbox" aria-label="Link to" style={popAt} onMouseDown={(e) => e.stopPropagation()}>
          {matches.length ? matches.map((m, i) => (
            <button key={m.key} type="button" role="option" aria-selected={i === mi} className={i === mi ? "is-on" : ""} onMouseDown={(e) => { e.preventDefault(); pickLink(m); }}>
              <b>{m.label}</b>
              <small>{m.group}{m.sub ? ` · ${m.sub}` : ""}</small>
            </button>
          )) : <p>No matches for “{mq.text}”</p>}
        </div>
      ) : null}
      <small className="sk-wsg-hint" role="status">{note}</small>
      <small className="sk-wsg-hint">Type = for math: =A1+B1 · =SUM(A1:A10) · AVERAGE, MIN, MAX, COUNT, ROUND, IF. Click a cell while typing a formula to add it.{mentions?.length ? " Type @ to link a bill, card, pay later or debt." : ""}{bills ? " Type @overdue to fill in every overdue bill." : ""}</small>
    </section>
  );
}

/** Cell text with its @[label](key) tokens as clickable chips (same look as the notes' @ links). */
function CellLinks({ text, onOpen: open, dbl, paid }: { text: string; onOpen: (key: string) => void; /** The cell opens it on a double-click; a single click only selects */ dbl?: boolean; paid: (key: string) => boolean }) {
  const out: ReactNode[] = [];
  let last = 0;
  for (const m of text.matchAll(LINK_RE)) {
    if (m.index! > last) out.push(text.slice(last, m.index));
    const key = m[2];
    out.push(
      <a
        key={m.index}
        className={`sk-ws-mention${paid(key) ? " is-paid" : ""}`}
        role="link"
        tabIndex={-1}
        title={`${m[1]}${paid(key) ? " (paid)" : ""} — ${dbl ? "double-click" : "click"} to open`}
        onMouseDown={dbl ? undefined : (e) => {
          e.preventDefault();
          e.stopPropagation();
          open(key);
        }}
      >
        @{m[1]}
      </a>,
    );
    last = m.index! + m[0].length;
  }
  if (last < text.length) out.push(text.slice(last));
  return <>{out}</>;
}
