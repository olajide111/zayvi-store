"use client";

import { useId } from "react";
import { Check } from "lucide-react";
import styles from "./size-picker.module.css";

export default function SizePicker({ sizes, selected, onSelect, required = false, guideId }: {
  sizes: string[];
  selected?: string;
  onSelect: (size: string, index: number) => void;
  required?: boolean;
  guideId?: string;
}) {
  const name = useId();
  return (
    <fieldset className={styles.picker}>
      <legend>Size</legend>
      <div className={styles.meta}>
        <span>{selected ? `Selected: ${selected}` : "Select a size"}</span>
        {guideId && <a href={`#${guideId}`} onClick={() => {
          const guide = document.getElementById(guideId);
          if (guide instanceof HTMLDetailsElement) guide.open = true;
        }}>Size guide</a>}
      </div>
      <div className={styles.tiles}>
        {sizes.map((size, index) => (
          <label key={size} className={styles.tile}>
            <input type="radio" name={name} value={size} checked={selected === size} required={required} onChange={() => onSelect(size, index)} />
            <span>{size}<Check className={styles.check} size={15} aria-hidden="true" /></span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}
