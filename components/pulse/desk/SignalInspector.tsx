"use client";

/**
 * The signal slide-over inspector (token: pulse-v7-desk-chrome) — the v7
 * mockup's zero-page-leave inspector. Everything it shows comes from the
 * signal index (lib/pulse/desk/signalIndex.ts) over the same snapshot the
 * tabs render: the state tag, the kv grid (Snapshot Print · Session
 * Change · Observed · Owning Desk), the Close-in-Range block for sector /
 * index rows, the Snapshot Context sentence, the pin toggle, Open in <Desk>
 * and the compare dock (both prints, Δ Relative Spread in pp — "—" when
 * either change is null — with the non-simultaneous-prints note).
 *
 * Dialog semantics: role="dialog" aria-modal="true" on the drawer; focus
 * moves in and returns to the opener; Esc and a backdrop click close it.
 */

import { useMemo, useState, type MouseEvent } from "react";
import { signedPct } from "@/lib/pulse/overviewStory";
import { pulseTabLabel } from "@/lib/pulse/desk/depth";
import {
  compareOptionsOf,
  signalCompare,
  type DeskSignal,
  type SignalComparison,
  type SignalIndex,
  type SignalOhlc,
} from "@/lib/pulse/desk/signalIndex";
import { useDialogFocus } from "./useDialogFocus";

export interface SignalInspectorProps {
  signal: DeskSignal | null;
  index: SignalIndex;
  pinned: boolean;
  onPin: () => void;
  onClose: () => void;
  onOpenDesk: (signal: DeskSignal) => void;
}

const DASH = "—";

function toneOf(v: number | null): string {
  return v === null ? "pb-mute" : v > 0 ? "pb-up" : v < 0 ? "pb-down" : "pb-mute";
}

/** The Close-in-Range block: a range bar with the 50% tick, plus L / O / H. */
function RangeBlock({ ohlc, changePct }: { ohlc: SignalOhlc; changePct: number | null }) {
  const pct = ohlc.rangePos;
  const leg = (v: number) => v.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const label =
    pct === null
      ? "Session range not observed"
      : `Closed ${pct.toFixed(1)}% of the way up the session range, from ${leg(ohlc.low)} to ${leg(ohlc.high)}`;
  return (
    <div className="pvd-range-block">
      <div className="pvd-range-head">
        <span className="pb-mute">Session Close in Range</span>
        <span className="pb-mono pvd-range-pct">{pct === null ? DASH : `${pct.toFixed(1)}%`}</span>
      </div>
      <div className="pvd-range-bar" role="img" aria-label={label}>
        {pct !== null && (
          <span
            className={`pvd-range-fill${changePct !== null && changePct < 0 ? " is-down" : ""}`}
            style={{ width: `${pct}%` }}
          />
        )}
        <span className="pvd-range-tick" aria-hidden="true" />
      </div>
      <div className="pvd-range-legs pb-mono pb-mute" aria-hidden="true">
        <span>L {leg(ohlc.low)}</span>
        <span>O {leg(ohlc.open)}</span>
        <span>H {leg(ohlc.high)}</span>
      </div>
    </div>
  );
}

function CompareResult({ compare }: { compare: SignalComparison }) {
  return (
    <div className="pvd-compare-result">
      <div className="pvd-compare-row">
        <span className="pb-mono">
          <strong>{compare.a.id}</strong> ({compare.a.priceText})
        </span>
        <span className={`pb-mono ${toneOf(compare.a.changePct)}`}>{signedPct(compare.a.changePct)}</span>
      </div>
      <div className="pvd-compare-row">
        <span className="pb-mono">
          <strong>{compare.b.id}</strong> ({compare.b.priceText})
        </span>
        <span className={`pb-mono ${toneOf(compare.b.changePct)}`}>{signedPct(compare.b.changePct)}</span>
      </div>
      <div className="pvd-compare-row pvd-compare-spread">
        <span className="pb-mute">Δ Relative Spread</span>
        <span className="pb-mono pvd-compare-spread-val">{compare.spreadText}</span>
      </div>
      <span className="pb-mute pvd-compare-note">
        Prints may be non-simultaneous ({compare.a.observedText ?? DASH} vs. {compare.b.observedText ?? DASH}).
      </span>
    </div>
  );
}

export function SignalInspector({ signal, index, pinned, onPin, onClose, onOpenDesk }: SignalInspectorProps) {
  const [compareId, setCompareId] = useState("");
  const drawerRef = useDialogFocus();
  const signalId = signal?.id ?? "";
  const groups = useMemo(() => compareOptionsOf(index, signalId).filter((g) => g.options.length > 0), [index, signalId]);
  const compare = useMemo(
    () => (signal && compareId !== "" ? signalCompare(index, signal.id, compareId) : null),
    [index, signal, compareId],
  );

  const onBackdropMouseDown = (event: MouseEvent<HTMLDivElement>) => {
    if (event.target === event.currentTarget) onClose();
  };

  return (
    <div className="pvd-slide-backdrop open" id="inspectBackdrop" onMouseDown={onBackdropMouseDown}>
      <aside
        className="pvd-slide-drawer"
        id="inspectDrawer"
        role="dialog"
        aria-modal="true"
        aria-labelledby="inspectTitle"
        ref={drawerRef}
        tabIndex={-1}
      >
        {signal === null ? (
          <>
            <div className="pvd-inspect-head">
              <h2 id="inspectTitle" className="pvd-inspect-title">
                Signal inspector
              </h2>
              <button type="button" className="pvd-util-btn" onClick={onClose}>
                Close
              </button>
            </div>
            <p className="pb-p">This signal is no longer in the current snapshot — nothing is shown rather than a remembered figure.</p>
          </>
        ) : (
          <>
            <div className="pvd-inspect-head">
              <div>
                {signal.stateLabel ? (
                  <span className={`pb-tag ${signal.stateCls ?? "pb-tag-muted"}`}>{signal.stateLabel}</span>
                ) : (
                  <span className="pb-tag pb-tag-muted" title="The wire disclosed no freshness state for this row">
                    {DASH}
                  </span>
                )}
                <p className="pvd-inspect-sub pb-mono">{signal.sub}</p>
                <h2 id="inspectTitle" className="pvd-inspect-title">
                  {signal.title}
                </h2>
              </div>
              <button type="button" className="pvd-util-btn" onClick={onClose}>
                Close
              </button>
            </div>

            <div className="pvd-drawer-kv">
              <div>
                <p className="pb-kpi-label">Snapshot Print</p>
                <p className="pb-kpi-val pvd-kv-val">{signal.priceText}</p>
              </div>
              <div>
                <p className="pb-kpi-label">Session Change</p>
                <p className={`pb-kpi-val pvd-kv-val ${toneOf(signal.changePct)}`}>{signedPct(signal.changePct)}</p>
              </div>
              <div>
                <p className="pb-kpi-label">Observed</p>
                <p className="pvd-kv-text">{signal.observedText ?? DASH}</p>
              </div>
              <div>
                <p className="pb-kpi-label">Owning Desk</p>
                <p className="pvd-kv-text">{pulseTabLabel(signal.tab)}</p>
              </div>
            </div>

            {signal.ohlc && <RangeBlock ohlc={signal.ohlc} changePct={signal.changePct} />}

            <div className="pvd-drawer-context-box">
              <p className="pvd-context-kicker">Snapshot Context</p>
              <p className="pb-p pvd-context-text">{signal.context}</p>
            </div>

            <div className="pvd-inspect-actions">
              <button
                type="button"
                className={`pvd-util-btn${pinned ? "" : " pvd-accent-btn"}`}
                aria-pressed={pinned}
                onClick={onPin}
              >
                {pinned ? "✓ Pinned in My Brief" : "+ Pin to My Brief"}
              </button>
              <button type="button" className="pvd-util-btn" onClick={() => onOpenDesk(signal)}>
                Open in {pulseTabLabel(signal.tab)} →
              </button>
            </div>

            <div className="pvd-compare-box">
              <label className="pb-kpi-label" htmlFor="compareSel">
                Compare side-by-side
              </label>
              <select className="pvd-compare-select" id="compareSel" value={compareId} onChange={(event) => setCompareId(event.target.value)}>
                <option value="">Pick another symbol to compare…</option>
                {groups.map((g) => (
                  <optgroup key={g.group} label={g.label}>
                    {g.options.map((o) => (
                      <option key={o.id} value={o.id}>
                        {o.id}
                      </option>
                    ))}
                  </optgroup>
                ))}
              </select>
              <div id="compareResult">{compare && <CompareResult compare={compare} />}</div>
            </div>

            <p className="pvd-inspect-foot pb-mute">
              Single-snapshot parity · Multi-day sparklines stay withheld until historical series are connected
              (zero fabricated trends).
            </p>
          </>
        )}
      </aside>
    </div>
  );
}
