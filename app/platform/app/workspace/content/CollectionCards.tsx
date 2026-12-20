"use client";

import { ArrowDown, ArrowUp, GripVertical, Layers3, Pencil, Plus, Trash2 } from "lucide-react";
import { useRef, useState, type PointerEvent } from "react";
import {
  merchantCategoryKey, merchantCollectionBody, merchantCollectionLimit, merchantCollectionNameLimit,
  merchantTabBodyLimit, type MerchantCollectionEntry,
} from "@/lib/merchant-preview-content";
import styles from "./content-editor.module.css";

export default function CollectionCards({ entries, onChange, canAdd }: {
  entries: MerchantCollectionEntry[];
  onChange: (body: string) => void;
  canAdd: boolean;
}) {
  const grid = useRef<HTMLOListElement>(null);
  const [edit, setEdit] = useState<{ category: string | null; name: string } | null>(null);
  const [removing, setRemoving] = useState<string | null>(null);
  const [drag, setDrag] = useState<{ source: string; target: string | null } | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  function move(from: number, to: number) {
    if (from < 0 || to < 0 || to >= entries.length || from === to) return;
    const next = [...entries];
    const [moved] = next.splice(from, 1);
    next.splice(to, 0, moved);
    onChange(merchantCollectionBody(next));
    setNotice(`${moved.name} moved to position ${to + 1} of ${entries.length}.`);
  }

  function dropTarget(event: PointerEvent<HTMLSpanElement>) {
    const card = document.elementFromPoint(event.clientX, event.clientY)?.closest<HTMLElement>("[data-collection-card]");
    return card && grid.current?.contains(card) ? card.dataset.collectionCard ?? null : null;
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
      <div className={styles.collectionEdit}>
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
          <p>Drag cards or use the arrows to set the order shoppers will see. Save your storefront draft when you’re done.</p>
        </div>
        <button type="button" className={styles.addCollection} disabled={!canAdd || entries.length >= merchantCollectionLimit}
          onClick={() => openEditor(null)}><Plus size={17} aria-hidden="true" /> Add collection</button>
      </div>
      {!canAdd && <p>Remove a custom tab to free a slot for collections.</p>}
      {entries.length >= merchantCollectionLimit && <p>All {merchantCollectionLimit} collection slots are in use.</p>}
      {edit?.category === null && nameEditor()}
      {entries.length ? (
        <ol ref={grid} className={styles.collectionGrid} role="list" aria-label="Storefront collection order">
          {entries.map((entry, index) => (
            <li key={entry.category} data-collection-card={entry.category} className={styles.collectionCard}
              data-dragging={drag?.source === entry.category || undefined}
              data-drop-target={drag?.target === entry.category && drag.source !== entry.category || undefined}>
              <div className={styles.collectionCardHeading}>
                <span className={styles.collectionIcon}><Layers3 size={20} aria-hidden="true" /></span>
                <strong>{entry.name}</strong>
                <span className={styles.collectionHandle} aria-hidden="true" title={`Drag ${entry.name}`}
                  onPointerDown={event => {
                    if (!event.isPrimary || event.button !== 0 || entries.length < 2) return;
                    event.preventDefault();
                    event.currentTarget.setPointerCapture(event.pointerId);
                    setDrag({ source: entry.category, target: null });
                  }}
                  onPointerMove={event => {
                    if (!event.currentTarget.hasPointerCapture(event.pointerId)) return;
                    const target = dropTarget(event);
                    setDrag(current => current && current.target !== target ? { ...current, target } : current);
                  }}
                  onPointerUp={event => {
                    if (!event.currentTarget.hasPointerCapture(event.pointerId)) return;
                    const target = dropTarget(event);
                    move(index, entries.findIndex(item => item.category === target));
                    setDrag(null);
                  }}
                  onLostPointerCapture={() => setDrag(null)}><GripVertical size={20} /></span>
              </div>
              <div className={styles.collectionActions}>
                <button type="button" aria-label={`Move ${entry.name} up`} title="Move up" disabled={index === 0} onClick={() => move(index, index - 1)}><ArrowUp size={16} aria-hidden="true" /></button>
                <button type="button" aria-label={`Move ${entry.name} down`} title="Move down" disabled={index === entries.length - 1} onClick={() => move(index, index + 1)}><ArrowDown size={16} aria-hidden="true" /></button>
                <button type="button" aria-label={`Edit ${entry.name}`} onClick={() => openEditor(entry.category, entry.name)}><Pencil size={15} aria-hidden="true" /> Edit</button>
                <button type="button" aria-label={`Delete ${entry.name}`} onClick={() => { setEdit(null); setRemoving(entry.category); }}><Trash2 size={15} aria-hidden="true" /> Delete</button>
              </div>
              {edit?.category === entry.category && nameEditor()}
              {removing === entry.category && (
                <div className={styles.collectionEdit}>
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
