// components/today/TodayShell.tsx — today-v7-unified-intelligence.
//
// The edition's shell pieces BELOW the site's global header (owned
// elsewhere): the Market Pulse desks strip, the My Brief drawer and the
// masthead tools row. SERVER components (zero JS of their own): the markup
// is static and the page's one client island (TodayInteractions) wires the
// behaviour. My Brief's storage keys are SHARED with Market Pulse
// (lib/today/briefStore) — a pin made here is waiting on the Pulse desk.

/** The six Market Pulse desks, in the strip's order. Descriptors are the
 *  prototype's. */
export const PULSE_DESKS = [
  { tab: "overview", label: "Overview", note: "Snapshot & breadth" },
  { tab: "global", label: "Global", note: "World · Crypto · FX" },
  { tab: "sectors", label: "Sectors", note: "Rotation & leaders" },
  { tab: "macro", label: "Macro & Brief", note: "Rates & regime" },
  { tab: "deals", label: "Block Deals", note: "Institutional prints" },
  { tab: "evidence", label: "Evidence", note: "Sources & freshness" },
] as const;

export function TodayDeskStrip() {
  return (
    <nav aria-label="Market Pulse desks" className="pulse-desk-nav" id="pulseDesks" data-pulse-desks tabIndex={-1}>
      <span className="pulse-desk-label">MARKET PULSE DESKS</span>
      {PULSE_DESKS.map((d) => (
        <a key={d.tab} href={`/pulse?tab=${d.tab}`}>
          {d.label} <small>{d.note}</small>
        </a>
      ))}
    </nav>
  );
}

/** Instruments a reader may pin from this page, with the Pulse desk each
 *  opens on (the shared pin ids — lib/today/briefStore). */
export const PINNABLE: ReadonlyArray<{ id: string; label: string }> = [
  { id: "NIFTY 50", label: "NIFTY 50" },
  { id: "SENSEX", label: "SENSEX" },
  { id: "BANK NIFTY", label: "BANK NIFTY" },
  { id: "S&P 500", label: "S&P 500" },
  { id: "GOLD", label: "GOLD" },
  { id: "SILVER", label: "SILVER" },
  { id: "WTI", label: "WTI" },
  { id: "BTC", label: "BITCOIN" },
  { id: "USD/INR", label: "USD / INR" },
];

/** A "+ / ✓" pin toggle. Pinned state is painted after hydration only
 *  (the pins live in the browser), so the server renders the unpinned
 *  state with an honest label. */
export function PinButton({ id, label }: { id: string; label: string }) {
  return (
    <button type="button" className="pin-btn today-tape-pin" data-pin={id} aria-pressed="false" aria-label={`Pin ${label} to My Brief`} title={`Pin ${label} to My Brief`}>
      +
    </button>
  );
}

export function TodayMastheadTools({ briefReady = false }: { briefReady?: boolean }) {
  return (
    <div className="masthead-right rt-masthead-tools" data-today-masthead-tools>
      <button type="button" className="util-btn" id="jumpDesks" data-today-jump-desks title="Jump to a Market Pulse desk">
        Jump <span className="kbd-hint" aria-hidden="true">⌘J</span>
      </button>
      {briefReady ? (
        <button type="button" className="util-btn" data-copy-brief="masthead" title="Copy the computed 4-line morning brief">
          Copy brief
        </button>
      ) : null}
      <button type="button" className="util-btn accent-btn" id="openSixtyBrief" data-today-sixty>
        60-Sec Brief
      </button>
      <button type="button" className="util-btn" id="toggleTodayBrief" data-today-brief-toggle aria-expanded="false" aria-controls="todayBriefDrawer">
        My Brief (<span id="todayPinCount" data-today-pin-count>0</span>)
      </button>
    </div>
  );
}

/** The drawer's pin row: every pinnable instrument the page shows, so a
 *  reader can pin without hunting for a "+" beside a figure. */
export function TodayBriefDrawer() {
  return (
    <section aria-label="My Brief: pinned market signals and desk note" className="desk-drawer today-brief-drawer" id="todayBriefDrawer" data-today-brief-drawer>
      <div className="drawer-grid">
        <div>
          <div className="drawer-title-row">
            <p className="drawer-title">My Pinned Signals</p>
            <button type="button" className="jump-link" id="clearTodayPins" data-today-clear-pins>
              Clear pins
            </button>
          </div>
          <p className="mute drawer-help">These pins are shared with Market Pulse in this browser. Pin an index, asset or currency here; it will be waiting in the other desk.</p>
          <div className="pin-chip-list rt-pin-palette" data-today-pin-palette aria-label="Pin a signal">
            {PINNABLE.map((p) => (
              <span key={p.id} className="pin-chip">
                <span className="chip-open">{p.label}</span>
                <PinButton id={p.id} label={p.label} />
              </span>
            ))}
          </div>
          <div className="pin-chip-list" id="todayPinList" data-today-pin-list>
            <span className="mute">No signals pinned yet. Use the + beside a figure.</span>
          </div>
        </div>
        <div>
          <div className="drawer-title-row">
            <p className="drawer-title">Today&rsquo;s Desk Note</p>
            <button type="button" className="jump-link" id="copyTodayMemo" data-today-copy-note>
              Copy note
            </button>
          </div>
          <p className="mute drawer-help">Your note is shared with Market Pulse through the same local browser storage.</p>
          <textarea className="note-input" id="todayDeskNote" data-today-desk-note placeholder="What matters in this session? What would change your read?" />
          <p aria-live="polite" className="drawer-status" id="todayNoteStatus" role="status">
            Saved locally in this browser.
          </p>
        </div>
      </div>
    </section>
  );
}
