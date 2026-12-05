"use client";

/**
 * Resale tab › Vinted (Randy 2026-12-05): a plain checklist of items to post on Vinted. Lives only on Life Hub
 * (not the Resale or Venture Lab sites). Add an item, tick it when it's posted, × to remove. Cloud-synced.
 */

import { useEffect, useState } from "react";
import { Group } from "../sticker/kit";
import { readSaved, writeSaved } from "../../lib/storage";

export const VINTED_KEY = "lifehub-vinted-list";
const VINTED_EVENT = "lifehub:vinted-list";
type VintedItem = { id: string; title: string; at: string; done?: string };

const load = () => readSaved<VintedItem[]>(VINTED_KEY, []);
function save(next: VintedItem[]) {
  writeSaved(VINTED_KEY, next);
  window.dispatchEvent(new CustomEvent(VINTED_EVENT));
}

export function VintedList() {
  const [items, setItems] = useState<VintedItem[]>(load);
  const [text, setText] = useState("");
  const [showDone, setShowDone] = useState(false);
  useEffect(() => {
    const reload = () => setItems(load());
    window.addEventListener(VINTED_EVENT, reload);
    window.addEventListener("lifehub:synced", reload);
    window.addEventListener("storage", reload);
    return () => {
      window.removeEventListener(VINTED_EVENT, reload);
      window.removeEventListener("lifehub:synced", reload);
      window.removeEventListener("storage", reload);
    };
  }, []);
  const put = (next: VintedItem[]) => {
    setItems(next);
    save(next);
  };
  const add = () => {
    const titles = text.split("\n").map((t) => t.trim()).filter(Boolean);
    if (!titles.length) return;
    const now = new Date().toISOString();
    put([...items, ...titles.map((title, n) => ({ id: `v${Date.now()}-${n}`, title, at: now }))]);
    setText("");
  };
  const toggle = (id: string) =>
    put(items.map((i) => (i.id === id ? { ...i, done: i.done ? undefined : new Date().toISOString() } : i)));
  const remove = (id: string) => put(items.filter((i) => i.id !== id));
  const open = items.filter((i) => !i.done);
  const done = items.filter((i) => i.done);
  const row = (i: VintedItem) => (
    <li key={i.id} className={`sk-vinted-row${i.done ? " is-done" : ""}`}>
      <label>
        <input type="checkbox" checked={Boolean(i.done)} onChange={() => toggle(i.id)} aria-label={`Posted ${i.title}`} />
        <span>{i.title}</span>
      </label>
      <button type="button" className="sk-vinted-x" onClick={() => remove(i.id)} aria-label={`Remove ${i.title}`} title="Remove">
        ×
      </button>
    </li>
  );
  return (
    <Group tone="vent" icon="tag" title="Vinted" meta={`${open.length} to post${done.length ? ` · ${done.length} posted` : ""}`} className="sk-vinted">
      <form
        className="sk-vinted-add"
        onSubmit={(e) => {
          e.preventDefault();
          add();
        }}
      >
        <input value={text} onChange={(e) => setText(e.target.value)} placeholder="Add an item to post on Vinted" aria-label="Add an item to post on Vinted" />
        <button type="submit" className="sk-btn is-small">Add</button>
      </form>
      {open.length ? <ul className="sk-vinted-list">{open.map(row)}</ul> : <p className="sk-vinted-empty">Nothing waiting to post.</p>}
      {done.length ? (
        <>
          <button type="button" className="sk-vinted-donebtn" aria-expanded={showDone} onClick={() => setShowDone(!showDone)}>
            {showDone ? "▾" : "▸"} Posted · {done.length}
          </button>
          {showDone ? <ul className="sk-vinted-list">{done.map(row)}</ul> : null}
        </>
      ) : null}
    </Group>
  );
}
