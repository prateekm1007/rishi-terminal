"use client";

/**
 * The My Brief desk drawer (token: pulse-v7-desk-chrome) — the v7 mockup's
 * collapsible reader-investment panel under the masthead: the pinned-signal
 * chips (a chip opens the inspector, × unpins), Clear, the desk note and
 * the two clipboard actions. It is an in-flow region (not a modal): the
 * masthead toggle owns its expanded state through aria-expanded /
 * aria-controls, and the section keeps its id whether open or closed.
 */

import { MAX_NOTE_LENGTH } from "@/lib/pulse/desk/storage";

export interface DeskDrawerProps {
  open: boolean;
  pins: readonly string[];
  note: string;
  onNote: (value: string) => void;
  onClear: () => void;
  onCopyBrief: () => void;
  onCopyMemo: () => void;
}

export function DeskDrawer({ open, pins, note, onNote, onClear, onCopyBrief, onCopyMemo }: DeskDrawerProps) {
  return (
    <section
      id="deskDrawer"
      className={`pvd-desk-drawer${open ? " open" : ""}`}
      aria-label="Personal pinned watchlist and desk note"
      hidden={!open}
    >
      {open && (
        <div className="pvd-drawer-grid">
          <div>
            <div className="pvd-drawer-head">
              <h3 className="pvd-drawer-title">My Pinned Signals</h3>
              <button type="button" className="pvd-jump-link" id="clearPinsBtn" onClick={onClear} disabled={pins.length === 0}>
                Clear
              </button>
            </div>
            <p className="pb-p pb-mute pvd-drawer-lede">
              Pin any index, crypto coin, FX pair, sector, or block deal with its + button. Click a chip to
              inspect it without leaving this page.
            </p>
            <div className="pvd-pin-chip-list" id="pinChipList">
              {pins.length === 0 ? (
                <span className="pb-mute pvd-drawer-empty">
                  No signals pinned yet — tap <strong>+</strong> on any card or row below.
                </span>
              ) : (
                pins.map((pin) => (
                  <span className="pvd-pin-chip" key={pin}>
                    <button type="button" className="pvd-chip-open" data-inspect={pin}>
                      {pin}
                    </button>
                    <button type="button" className="pvd-chip-x" data-unpin={pin} aria-label={`Unpin ${pin}`}>
                      ×
                    </button>
                  </span>
                ))
              )}
            </div>
          </div>
          <div>
            <div className="pvd-drawer-head">
              <h3 className="pvd-drawer-title">Today&rsquo;s Desk Note</h3>
              <span className="pvd-drawer-actions">
                <button type="button" className="pvd-jump-link" id="copyMemoBtn" onClick={onCopyMemo}>
                  Copy Markdown Memo
                </button>
                <button type="button" className="pvd-jump-link" id="copyBriefBtn" onClick={onCopyBrief}>
                  Copy Brief
                </button>
              </span>
            </div>
            <p className="pb-p pb-mute pvd-drawer-lede">Saved in this browser only — it is here for your next visit.</p>
            <textarea
              id="deskNoteInput"
              className="pvd-note-input"
              aria-label="Today's desk note"
              placeholder="What are you watching before the next session?"
              value={note}
              maxLength={MAX_NOTE_LENGTH}
              rows={3}
              onChange={(event) => onNote(event.target.value)}
            />
          </div>
        </div>
      )}
    </section>
  );
}
