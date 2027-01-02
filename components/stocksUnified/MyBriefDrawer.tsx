"use client";

// components/stocksUnified/MyBriefDrawer.tsx — "My Brief" on /stocks
// (stocks-unified-v2 prototype): pinned symbols and the desk note, on the
// SHARED storage keys Today and Pulse already own (rishi_pulse_pins_v3,
// rishi_pulse_note_v3). State is owned by the gate; this component only
// renders it. Loaded on demand — never in the first-load bundle.
import { Drawer } from "@/components/v81/Drawer";

export interface MyBriefDrawerProps {
  pins: readonly string[];
  note: string;
  onUnpin: (symbol: string) => void;
  onNote: (value: string) => void;
  onClose: () => void;
}

export function MyBriefDrawer({ pins, note, onUnpin, onNote, onClose }: MyBriefDrawerProps) {
  return (
    <Drawer open onClose={onClose} title={<h2 className="su-h2" id="su-brief-title">My Brief</h2>} titleId="su-brief-title" width={440}>
      <div className="su-brief" data-su-brief={pins.length ? "pins" : "empty"}>
        <section aria-label="Pinned signals">
          <div className="su-eyebrow">Pinned signals</div>
          {pins.length === 0 ? (
            <p className="su-rail-note">No pinned signals yet.</p>
          ) : (
            <ul className="su-pins">
              {pins.map((pin) => (
                <li key={pin} className="su-rail-row">
                  <strong>{pin}</strong>
                  <button type="button" className="su-btn" onClick={() => onUnpin(pin)} aria-label={`Remove ${pin}`}>Remove</button>
                </li>
              ))}
            </ul>
          )}
        </section>
        <section aria-label="Personal desk note">
          <label className="su-eyebrow" htmlFor="su-brief-note">Personal desk note</label>
          <textarea id="su-brief-note" rows={6} value={note} onChange={(e) => onNote(e.target.value)} placeholder="Notes persist in this browser…" />
        </section>
        <p className="su-rail-note">Saved in this browser — sync across devices needs a signed-in preferences store.</p>
      </div>
    </Drawer>
  );
}
