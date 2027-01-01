"use client";

/**
 * The command palette (token: pulse-v7-desk-chrome) — the v7 mockup's
 * Quick Jump (`⌘K` / Ctrl+K / `/`). A combobox whose listbox owns the
 * items: substring filter over label + kind + sub, ArrowUp/ArrowDown to
 * move, Enter to run, Esc (the desk's global handler) or a backdrop click
 * to close. Focus lands in the input on open and returns to the opener on
 * close (useDialogFocus).
 */

import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type MouseEvent } from "react";
import { filterPaletteItems, stepPaletteCursor, type PaletteItem } from "@/lib/pulse/desk/palette";
import { useDialogFocus } from "./useDialogFocus";

export interface CommandPaletteProps {
  items: readonly PaletteItem[];
  onClose: () => void;
  onRun: (item: PaletteItem) => void;
}

export function CommandPalette({ items, onClose, onRun }: CommandPaletteProps) {
  const [query, setQuery] = useState("");
  const [cursor, setCursor] = useState(0);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const backdropRef = useDialogFocus({ initial: inputRef });
  const filtered = useMemo(() => filterPaletteItems(items, query), [items, query]);

  useEffect(() => {
    document.getElementById(`cmd-opt-${cursor}`)?.scrollIntoView({ block: "nearest" });
  }, [cursor, filtered]);

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "ArrowDown") {
      event.preventDefault();
      setCursor((c) => stepPaletteCursor(c, 1, filtered.length));
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      setCursor((c) => stepPaletteCursor(c, -1, filtered.length));
    } else if (event.key === "Enter") {
      event.preventDefault();
      const item = filtered[cursor];
      if (item) onRun(item);
    }
  };

  const onBackdropMouseDown = (event: MouseEvent<HTMLDivElement>) => {
    if (event.target === event.currentTarget) onClose();
  };

  return (
    <div className="pvd-modal-backdrop open" ref={backdropRef} onMouseDown={onBackdropMouseDown}>
      <div
        className="pvd-modal-card pvd-cmd-card"
        id="cmdModal"
        role="dialog"
        aria-modal="true"
        aria-label="Quick jump command palette"
      >
        <div className="pvd-cmd-head">
          <span className="pb-mono pb-mute">Quick Jump · Tabs, Symbols &amp; Evidence</span>
          <span className="pb-mono pb-mute">Esc to close · 1–6 tabs</span>
        </div>
        <input
          ref={inputRef}
          type="text"
          className="pvd-cmd-input"
          id="cmdInput"
          role="combobox"
          aria-expanded="true"
          aria-controls="cmdList"
          aria-autocomplete="list"
          aria-label="Search tabs, symbols and evidence states"
          aria-activedescendant={filtered[cursor] ? `cmd-opt-${cursor}` : undefined}
          placeholder="Search a tab, symbol, sector or evidence state…"
          autoComplete="off"
          value={query}
          onChange={(event) => {
            setQuery(event.target.value);
            setCursor(0);
          }}
          onKeyDown={onKeyDown}
        />
        {filtered.length === 0 ? (
          <div className="pvd-cmd-list pvd-cmd-empty pb-mute">No match for &ldquo;{query.trim()}&rdquo;.</div>
        ) : (
          <div className="pvd-cmd-list" id="cmdList" role="listbox" aria-label="Commands">
            {filtered.map((item, i) => (
              <div
                key={item.id}
                id={`cmd-opt-${i}`}
                role="option"
                aria-selected={i === cursor}
                className={`pvd-cmd-item${i === cursor ? " selected" : ""}`}
                onMouseEnter={() => setCursor(i)}
                onClick={() => onRun(item)}
              >
                <span>{item.label}</span>
                <span className="pvd-cmd-kind">{item.kind} · {item.sub}</span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
