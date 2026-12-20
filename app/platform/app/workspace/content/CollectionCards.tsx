"use client";

import { ArrowDown, ArrowUp, GripVertical, Layers3, LayoutGrid, List, Pencil, Plus, Trash2 } from "lucide-react";
import { useEffect, useRef, useState, type PointerEvent } from "react";
import {
  merchantCategoryKey, merchantCollectionBody, merchantCollectionLimit, merchantCollectionNameLimit,
  merchantTabBodyLimit, type MerchantCollectionEntry,
} from "@/lib/merchant-preview-content";
import styles from "./content-editor.module.css";

type CollectionDrag = { pointerId: number; x: number; y: number; frame: number };
const scrollEdge = 52;

export default function CollectionCards({ entries, onChange, canAdd }: {
  entries: MerchantCollectionEntry[];
  onChange: (body: string) => void;
  canAdd: boolean;
}) {
  const collectionList = useRef<HTMLOListElement>(null);
  const activeDrag = useRef<CollectionDrag | null>(null);
  const [edit, setEdit] = useState<{ category: string | null; name: string } | null>(null);
  const [removing, setRemoving] = useState<string | null>(null);
  const [drag, setDrag] = useState<{ source: string; target: string | null } | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [view, setView] = useState<"list" | "grid">("grid");

  useEffect(() => () => {
    if (activeDrag.current) cancelAnimationFrame(activeDrag.current.frame);
  }, []);

  function move(from: number, to: number) {
    if (from < 0 || to < 0 || to >= entries.length || from === to) return;
    const next = [...entries];
    const [moved] = next.splice(from, 1);
    next.splice(to, 0, moved);
    onChange(merchantCollectionBody(next));
    setNotice(`${moved.name} moved to position ${to + 1} of ${entries.length}.`);
  }

  function dropTarget(x: number, y: number) {
    const list = collectionList.current;
    if (!list) return null;
    const bounds = list.getBoundingClientRect();
    const hit = document.elementFromPoint(x, y);
    if (!hit || !list.contains(hit) || x < bounds.left || x > bounds.right || y < bounds.top || y > bounds.bottom) return null;
    const hovered = hit.closest<HTMLElement>("[data-collection-card]");
    if (hovered) return hovered.dataset.collectionCard ?? null;

    // The grid gaps are part of the drop area too.
    let nearest: string | null = null;
    let shortest = Infinity;
    for (const card of list.querySelectorAll<HTMLElement>("[data-collection-card]")) {
      const rect = card.getBoundingClientRect();
      const dx = Math.max(rect.left - x, x - rect.right, 0);
      const dy = Math.max(rect.top - y, y - rect.bottom, 0);
      const distance = dx * dx + dy * dy;
      if (distance < shortest) {
        nearest = card.dataset.collectionCard ?? null;
        shortest = distance;
      }
    }
    return nearest;
  }

  function updateDropTarget(x: number, y: number) {
    const target = dropTarget(x, y);
    setDrag(current => current && current.target !== target ? { ...current, target } : current);
  }

  function scrollWhileDragging() {
    const pointer = activeDrag.current;
    const bounds = collectionList.current?.getBoundingClientRect();
    if (!pointer || !bounds) return;
    pointer.frame = 0;
    if (pointer.x < bounds.left || pointer.x > bounds.right || pointer.y < 0 || pointer.y > window.innerHeight) return;
    const pixels = pointer.y < scrollEdge
      ? -Math.min(scrollEdge - pointer.y, Math.max(0, -bounds.top))
      : Math.min(Math.max(0, pointer.y - (window.innerHeight - scrollEdge)), Math.max(0, bounds.bottom - window.innerHeight));
    if (!pixels) return;
    const previous = window.scrollY;
    window.scrollBy({ top: pixels / 4, behavior: "instant" });
    if (window.scrollY === previous) return;
    updateDropTarget(pointer.x, pointer.y);
    pointer.frame = requestAnimationFrame(scrollWhileDragging);
  }

  function startDrag(event: PointerEvent<HTMLLIElement>, source: string) {
    if (!event.isPrimary || event.button !== 0 || entries.length < 2 || activeDrag.current) return;
    if (!(event.target instanceof Element) || event.target.closest("button, [data-collection-editor]")) return;
    if (event.pointerType !== "mouse" && !event.target.closest("[data-collection-grab]")) return;
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    activeDrag.current = { pointerId: event.pointerId, x: event.clientX, y: event.clientY, frame: 0 };
    setDrag({ source, target: null });
  }

  function trackDrag(event: PointerEvent<HTMLLIElement>) {
    const pointer = activeDrag.current;
    if (!pointer || pointer.pointerId !== event.pointerId) return;
    pointer.x = event.clientX;
    pointer.y = event.clientY;
    updateDropTarget(pointer.x, pointer.y);
    if (!pointer.frame) pointer.frame = requestAnimationFrame(scrollWhileDragging);
  }

  function finishDrag(event: PointerEvent<HTMLLIElement>, index?: number) {
    const pointer = activeDrag.current;
    if (!pointer || pointer.pointerId !== event.pointerId) return;
    cancelAnimationFrame(pointer.frame);
    activeDrag.current = null;
    setDrag(null);
    if (index === undefined) return;
    const target = dropTarget(event.clientX, event.clientY);
    move(index, entries.findIndex(item => item.category === target));
  }

  function openEditor(category: string | null, name = "") {
    setRemoving(null);
    setError("");
    setEdit({ category, name });
  }

  function saveName() {
    if (!edit) return;
    const name = edit.name.trim();
    const key = merchantCategoryKey(name);
    if (!key || name.length > merchantCollectionNameLimit || /\p{Cc}/u.test(name)) {
      setError("Enter a collection name with letters or numbers.");
      return;
    }
    if (entries.some(entry => entry.category !== edit.category &&
        (merchantCategoryKey(entry.name) === key || (!edit.category && merchantCategoryKey(entry.category) === key)))) {
      setError("That collection name is already in use.");
      return;
    }
    if (!edit.category && (!canAdd || entries.length >= merchantCollectionLimit)) return;
    const next = edit.category
      ? entries.map(entry => entry.category === edit.category ? { ...entry, name } : entry)
      : [...entries, { name, category: name }];
    const body = merchantCollectionBody(next);
    if (body.length > merchantTabBodyLimit) {
      setError("Shorten this name to fit within the collection limit.");
      return;
    }
    onChange(body);
    setNotice(edit.category ? `Collection renamed to ${name}.` : `${name} added.`);
    setEdit(null);
  }

  function nameEditor() {
    if (!edit) return null;
    return (
      <div className={styles.collectionEdit} data-collection-editor>
        <label htmlFor="storefront-collection-name">Collection name</label>
        <input id="storefront-collection-name" value={edit.name} maxLength={merchantCollectionNameLimit} autoFocus
          aria-invalid={Boolean(error)} aria-describedby={error ? "storefront-collection-error" : undefined}
          onChange={event => { setEdit({ ...edit, name: event.target.value }); setError(""); }}
          onKeyDown={event => {
            if (event.key === "Enter") { event.preventDefault(); saveName(); }
            if (event.key === "Escape") { event.preventDefault(); setEdit(null); }
          }} />
        {error && <p id="storefront-collection-error" role="alert">{error}</p>}
        <div className={styles.collectionActions}>
          <button type="button" data-primary onClick={saveName}>{edit.category ? "Save name" : "Add to collections"}</button>
          <button type="button" onClick={() => setEdit(null)}>Cancel</button>
        </div>
      </div>
    );
  }

  return (
    <section id="storefront-collections" className={styles.section} aria-labelledby="storefront-collections-heading">
      <div className={styles.collectionHeader}>
        <div>
          <h2 id="storefront-collections-heading">Collections</h2>
          <p>Drag a collection by its name or grip, or use the arrows. Save your storefront draft when you’re done.</p>
        </div>
        <div className={styles.collectionHeaderActions}>
          <div className={styles.collectionViews} role="group" aria-label="Collection view">
            <button type="button" aria-pressed={view === "list"} onClick={() => setView("list")}>
              <List size={16} aria-hidden="true" /> List
            </button>
            <button type="button" aria-pressed={view === "grid"} onClick={() => setView("grid")}>
              <LayoutGrid size={16} aria-hidden="true" /> Grid
            </button>
          </div>
          <button type="button" className={styles.addCollection} disabled={!canAdd || entries.length >= merchantCollectionLimit}
            onClick={() => openEditor(null)}><Plus size={17} aria-hidden="true" /> Add collection</button>
        </div>
      </div>
      {!canAdd && <p>Remove a custom tab to free a slot for collections.</p>}
      {entries.length >= merchantCollectionLimit && <p>All {merchantCollectionLimit} collection slots are in use.</p>}
      {edit?.category === null && nameEditor()}
      {entries.length ? (
        <ol ref={collectionList} className={styles.collectionGrid} data-view={view} role="list" aria-label="Storefront collection order">
          {entries.map((entry, index) => (
            <li key={entry.category} data-collection-card={entry.category} className={styles.collectionCard}
              data-sortable={entries.length > 1 || undefined}
              data-dragging={drag?.source === entry.category || undefined}
              data-drop-target={drag?.target === entry.category && drag.source !== entry.category || undefined}
              onPointerDown={event => startDrag(event, entry.category)}
              onPointerMove={trackDrag}
              onPointerUp={event => finishDrag(event, index)}
              onPointerCancel={event => finishDrag(event)}
              onLostPointerCapture={event => finishDrag(event)}>
              <div className={styles.collectionCardHeading} data-collection-grab title={entries.length > 1 ? `Drag ${entry.name}` : undefined}>
                <span className={styles.collectionIcon}><Layers3 size={20} aria-hidden="true" /></span>
                <strong>{entry.name}</strong>
                <span className={styles.collectionHandle} aria-hidden="true"><GripVertical size={20} /></span>
              </div>
              <div className={styles.collectionActions}>
                <button type="button" aria-label={`Move ${entry.name} up`} title="Move up" disabled={index === 0} onClick={() => move(index, index - 1)}><ArrowUp size={16} aria-hidden="true" /></button>
                <button type="button" aria-label={`Move ${entry.name} down`} title="Move down" disabled={index === entries.length - 1} onClick={() => move(index, index + 1)}><ArrowDown size={16} aria-hidden="true" /></button>
                <button type="button" aria-label={`Edit ${entry.name}`} onClick={() => openEditor(entry.category, entry.name)}><Pencil size={15} aria-hidden="true" /> Edit</button>
                <button type="button" aria-label={`Delete ${entry.name}`} onClick={() => { setEdit(null); setRemoving(entry.category); }}><Trash2 size={15} aria-hidden="true" /> Delete</button>
              </div>
              {edit?.category === entry.category && nameEditor()}
              {removing === entry.category && (
                <div className={styles.collectionEdit} data-collection-editor>
                  <p>Remove {entry.name} from your collections?</p>
                  <div className={styles.collectionActions}>
                    <button type="button" data-danger onClick={() => {
                      onChange(merchantCollectionBody(entries.filter(item => item.category !== entry.category)));
                      setNotice(`${entry.name} removed.`);
                      setRemoving(null);
                    }}>Remove collection</button>
                    <button type="button" onClick={() => setRemoving(null)}>Cancel</button>
                  </div>
                </div>
              )}
            </li>
          ))}
        </ol>
      ) : !edit && <p className={styles.collectionEmpty}>Add your first collection to organise your storefront.</p>}
      <p role="status" className={styles.collectionStatus}>{notice}</p>
    </section>
  );
}
