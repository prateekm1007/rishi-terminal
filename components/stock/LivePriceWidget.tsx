'use client';

import { useCallback, useState, useEffect, useRef } from 'react';
import { Stock } from '../../lib/types';
import { formatInstrumentPrice } from '../../lib/priceChartContract';
import {
  presentationState,
  statusLabel,
  statusColor,
  displayedAbsChange,
  formatChangePair,
  observationLabel,
  observationLabelServer,
  type PresentationState,
} from '../../lib/pricePresentation';

interface LiveEntry {
  price?: number;
  change?: number;
  changePercent24h?: number;
  changeAbs?: number;
  source?: string;
  status?: string;
  /** The server's upstream observation time (ISO) — null when the
   *  upstream disclosed none. Round 9: this, never `new Date()`, is the
   *  "Updated …" clock. */
  observedAt?: string | null;
  lastUpdated?: string | null;
}

interface LivePriceWidgetProps {
  stock: Stock;
  /** X3 (Round 11): the SSR initial observation — a read-only peek at the
   *  shared quote cache taken on the server. Null when nothing is cached;
   *  the first paint then shows the honest UNAVAILABLE state (never
   *  "FETCHING") and the client fetch on mount fills the tile. */
  initialEntry?: LiveEntry | null;
  /** P0 (Round 52, founder order 2026-10-12): the page's regeneration
   *  clock (epoch ms). The first paint computes the observation label
   *  from THIS value — SSR and hydration render byte-identical output
   *  (Rule 18) — and the mount effect recomputes with the viewer's clock
   *  so the freshness rule ("a quote older than 15 minutes shows
   *  'as of <time> · stale'") and the market status are true at DISPLAY
   *  TIME, never at the ISR regeneration time frozen into the HTML. */
  renderedAtMs: number;
}

/**
 * Phase 5.1 (T47/T57 correction): the seed price is NEVER rendered as a
 * live quote. Until the canonical API supplies an observation the tile
 * shows "—"; the status label derives from the server's provenance status
 * (LIVE/CACHED/DERIVED/STATIC/UNAVAILABLE, with Yahoo-transported quotes
 * labelled DELAYED). The previous behavior — seed price on screen with a
 * pulsing "LIVE" badge even when the API returned UNAVAILABLE — was a
 * provenance violation and is removed.
 */
export function LivePriceWidget({ stock, initialEntry = null, renderedAtMs }: LivePriceWidgetProps) {
  // X3: the first paint renders the SSR observation verbatim (or the
  // honest UNAVAILABLE state) — hydration and the server render produce
  // identical output, and "⟳ FETCHING" only ever appears for
  // post-hydration REfetches (an already-rendered tile refreshing), never
  // in the first byte. All values derive from the server-disclosed
  // observation (deterministic — Rule 18); nothing here reads the clock.
  const initialPrice =
    initialEntry != null &&
    typeof initialEntry.price === 'number' &&
    Number.isFinite(initialEntry.price) &&
    initialEntry.price > 0
      ? initialEntry.price
      : null;
  const initialUsable = initialPrice !== null;
  const initialPct =
    initialUsable && initialEntry != null
      ? (typeof initialEntry.changePercent24h === 'number'
          ? initialEntry.changePercent24h
          : typeof initialEntry.change === 'number'
            ? initialEntry.change
            : null)
      : null;
  const [displayPrice, setDisplayPrice]       = useState<number | null>(initialPrice);
  const [changePercent, setChangePercent]     = useState<number | null>(initialPct);
  const [changeAbs, setChangeAbs]             = useState<number | null>(
    initialPrice !== null
      ? displayedAbsChange(initialPrice, initialPct, initialEntry?.changeAbs)
      : null,
  );
  // FRESHNESS SEMANTICS (2026-12-29): the LIVE claim requires a fresh
  // OBSERVATION — the initial state derives from the page's regeneration
  // clock (SSR + hydration agree, Rule 18), refetches from the then-clock.
  const [state, setState]                     = useState<PresentationState>(presentationState(initialEntry, renderedAtMs));
  const [source, setSource]                   = useState<string | undefined>(initialEntry?.source);
  const [loading, setLoading]                 = useState(false);
  // Y3/P0: the observed-at ISO string is kept so the observation line renders
  // from the shared label builder (date + tz + freshness + market state).
  // P0 (Round 52): the label's clock is DISPLAY TIME — initialised to the
  // page's regeneration clock (deterministic first paint, Rule 18) and
  // recomputed with the viewer's clock after hydration, then every 30 s so
  // a tab left open honestly transitions a quote past the 15-minute stale
  // line even when its refetches stop landing. Market status derives from
  // IST trading hours at that clock (founder order 12 Oct 2026) — the
  // regen-time market state is no longer frozen into the label.
  const [observedIso, setObservedIso]         = useState<string | null>(initialUsable && initialEntry != null ? (initialEntry.observedAt ?? initialEntry.lastUpdated ?? null) : null);
  const [displayNow, setDisplayNow]           = useState<number>(renderedAtMs);
  // Round 53 (founder order 12 Oct 2026, item 2): while the label clock is
  // still the page's regeneration clock (SSR + the hydration-matching first
  // paint — Rule 18), the observation line renders the SERVER variant —
  // stamp + monotonic staleness + "(server render)" disclosure, and NO
  // market status: a prerender cannot know when the viewer will read it.
  // The first display-time tick (and any successful client refetch) flips
  // this flag and the full display-time label takes over — market status
  // computed from the viewer's clock, per the founder's words: "let the
  // client compute open or closed."
  const [liveClock, setLiveClock]              = useState(false);
  const [flashGreen, setFlashGreen]           = useState(false);
  const [flashRed, setFlashRed]               = useState(false);
  const prevPriceRef                          = useRef<number | null>(initialPrice);

  // ENG-6: useCallback keyed on the only reactive input (stock.symbol)
  // so the mount effect can depend on the function itself honestly.
  const fetchPrice = useCallback(async () => {
    // X3: the ⟳ FETCHING badge only ever appears for REfetches — a tile
    // that already renders an observation refreshing itself, post-hydration.
    // It must never appear in the first byte (SSR renders the cached
    // observation or the honest UNAVAILABLE state instead).
    if (prevPriceRef.current !== null) setLoading(true);
    try {
      const res = await fetch('/api/prices/batch', {
        method:  'POST',
        headers: { 'Content-Type': 'application/json' },
        body:    JSON.stringify({ symbols: [stock.symbol] }),
      });
      if (!res.ok) throw new Error('API error');
      const data = await res.json();
      const entry = data?.[stock.symbol] as LiveEntry | undefined;
      if (!entry) {
        setState('unavailable');
        return;
      }

      const next = presentationState(entry, Date.now());
      setSource(entry.source);
      setState(next);

      // Only a usable observation updates the displayed number. UNAVAILABLE
      // responses leave the previous observation on screen but relabel it —
      // they never fabricate a price and never show the seed value.
      if (typeof entry.price === 'number' && Number.isFinite(entry.price) && entry.price > 0) {
        const newPrice  = entry.price;
        const prevPrice = prevPriceRef.current;

        // Flash animation on price change
        if (prevPrice !== null && newPrice > prevPrice) {
          setFlashGreen(true);
          setTimeout(() => setFlashGreen(false), 600);
        } else if (prevPrice !== null && newPrice < prevPrice) {
          setFlashRed(true);
          setTimeout(() => setFlashRed(false), 600);
        }

        prevPriceRef.current = newPrice;
        setDisplayPrice(newPrice);
        // The API transports only a PERCENT change (lib/livePrice.ts reads
        // regularMarketChangePercent / pChange — `change` and
        // `changePercent24h` are the same number). The absolute move is
        // derived from this observation's own price + percent (H2): mixing
        // the live price with the seed `stock.price` produced
        // "−1.63% (−1332.30)" on /stock/RELIANCE.
        // Round 9 (Rule 16): a MISSING change stays null — it renders as
        // "—", never as a fabricated 0.00% / +0.00 move.
        const pct =
          typeof entry.changePercent24h === 'number' ? entry.changePercent24h :
          typeof entry.change           === 'number' ? entry.change           : null;
        setChangePercent(pct);
        setChangeAbs(displayedAbsChange(newPrice, pct, entry.changeAbs));
        // Y3: keep the disclosed ISO so the stamp + market-state label can
        // re-render from the shared builder (the legacy lastUpdated Date
        // state is gone — no bare clock is rendered anywhere).
        setObservedIso(entry.observedAt ?? entry.lastUpdated ?? null);
        // Round 53: a client-fetched observation is displayed with the
        // CLIENT's clock — the "(server render)" disclosure no longer
        // applies to it the moment this refresh lands.
        setLiveClock(true);
        setDisplayNow(Date.now());
      }
    } catch (err) {
      console.error('[LivePriceWidget] fetch error:', err);
      setState('unavailable');
    } finally {
      setLoading(false);
    }
  }, [stock.symbol]);

  useEffect(() => {
    // ENG-6: the initial refetch is deferred one tick off the effect body
    // (a synchronous setLoading(true) cascaded renders); the 60 s
    // revalidation cadence is unchanged and the first paint keeps its
    // deterministic SSR-matching state (Rule 18).
    const first = setTimeout(fetchPrice, 0);
    const interval = setInterval(fetchPrice, 60000);
    return () => { clearTimeout(first); clearInterval(interval); };
  }, [fetchPrice]);

  // P0 (Round 52): the display-time clock — after the deterministic first
  // paint, the label recomputes from the viewer's clock (and every 30 s) so
  // the freshness rule and the IST trading-hours market status are true at
  // DISPLAY TIME (founder order, 12 Oct 2026: "Compute market status from
  // IST trading hours at display time"). The first hop is deferred off the
  // effect body (setTimeout 0) so the update is an async transition, not a
  // synchronous setState-in-effect cascade.
  useEffect(() => {
    const tick = () => {
      setDisplayNow(Date.now());
      setLiveClock(true);
    };
    const first = setTimeout(tick, 0);
    const interval = setInterval(tick, 30_000);
    return () => {
      clearTimeout(first);
      clearInterval(interval);
    };
  }, []);

  // Round 9: the display pair (and its direction/color claim) comes from
  // the shared formatter — a missing change renders "—" with no arrow and
  // no green/red claim; a genuine 0.00% is a real observation.
  const change = formatChangePair(changePercent, changeAbs);
  const hasPrice = displayPrice !== null;
  // R16 C5: typed 52W metadata accessor — replaces the previous repeated
  // `stock as any` casts (the lint ratchet owns every warning in this file).
  const range52w = (stock as { metadata?: { high52w?: number; low52w?: number } }).metadata;
  const changeColor =
    !hasPrice || change.positive === null
      ? 'var(--text-muted)'
      : change.positive
        ? 'var(--accent-green)'
        : 'var(--accent-red)';

  const flashBg = flashGreen
    ? 'rgba(0,186,124,0.15)'
    : flashRed
    ? 'rgba(244,33,46,0.15)'
    : 'var(--bg-card)';

  return (
    <div style={{
      background:    flashBg,
      border:        '1px solid var(--border-primary)',
      borderRadius:  12,
      padding:       '20px 24px',
      // Z5 CLS reservation: a FIXED footprint (not minWidth) — the widget's
      // own content updates (mount refetch rewriting the Y3 observation
      // line) must re-flow INSIDE a stable box, never the header row
      // (the auto-width box measured +0.058 CLS on a throttled load).
      width:         380,
      boxSizing:     'border-box',
      transition:    'background 0.3s ease',
    }}>
      {/* Label row */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 }}>
        <span style={{ fontSize: 9, fontFamily: 'monospace', color: 'var(--text-muted)', letterSpacing: 2 }}>
          PRICE
        </span>
        {loading ? (
          <span style={{ fontSize: 9, color: 'var(--accent-gold)', fontFamily: 'monospace' }}>
            ⟳ FETCHING
          </span>
        ) : (
          <span style={{
            fontSize:   9,
            fontFamily: 'monospace',
            color:      state === 'live' ? 'var(--accent)' : state === 'cached' || state === 'derived' ? 'var(--warn-fg)' : 'var(--text-muted)',
            display:    'flex',
            alignItems: 'center',
            gap:        4,
          }}>
            {state === 'live' && (
              <span style={{
                width:        6,
                height:       6,
                borderRadius: '50%',
                background:   'var(--accent)',
                display:      'inline-block',
                animation:    'pulse 2s infinite',
              }} />
            )}
            {statusLabel(state, source)}
          </span>
        )}
      </div>

      {/* Main price — "—" until a real server observation exists (T57) */}
      <div style={{
        fontSize:    36,
        fontFamily:  'monospace',
        fontWeight:  700,
        color:       'var(--text-primary)',
        lineHeight:  1,
        marginBottom: 8,
        letterSpacing: -1,
      }}>
        {/* PR-W5.1: the header price carries the instrument class's currency
            symbol and precision from the shared contract (₹ + 2 decimals on
            INR equities) — the audit's header read "1,187.70" with no
            currency while the same page's metrics read "₹". */}
        {hasPrice ? (formatInstrumentPrice(displayPrice, 'inr-equity')?.text ?? '—') : '—'}
      </div>

      {/* Change row — Round 9 (Rule 16): a missing change is "—", never a
          fabricated 0.00% with an arrow (formatChangePair owns the shape). */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <span style={{
          fontSize:   13,
          fontFamily: 'monospace',
          fontWeight: 700,
          color:      changeColor,
        }}>
          {hasPrice ? change.pctText : '—'}
        </span>
        <span style={{
          fontSize:   11,
          fontFamily: 'monospace',
          color:      'var(--text-muted)',
        }}>
          {hasPrice ? change.absText : '—'}
        </span>
      </div>

      {/* Last updated — the UPSTREAM observation time when disclosed
          (Round 9), stamped Y3-style: IST date + clock + timezone. Round 53
          (founder item 2): the FIRST BYTE carries no market status at all —
          "as of <time> (server render)" (plus the monotonic "· stale" marker
          when stale at regeneration); after hydration the display-time label
          takes over ("… · market open · intraday quote" / "as of … · stale"). R16 C5: absent an observation the line's GEOMETRY is
          still reserved — the late-arriving attribution used to grow the
          tile and push the whole content-wrapper down (measured CLS 0.053
          on mobile, Lighthouse layout-shift trace).
          R18 fix(C5): the reserve and the real line are BOTH fixed at the
          2-line height (2 × 14px lineHeight, overflow hidden). The real
          label wraps to two lines at the tile's fixed 380px width — the
          old 1-line (14px) reserve made the tile grow by the second line
          and shift the content-wrapper (deterministic CLS 0.038396,
          reproduced locally and in CI; docs/evidence/round18/). A fixed
          2-line footprint can never change height on the late fill, so
          the shift is structurally impossible; no honest text is
          truncated. */}
      {(() => {
        // Round 53 (founder item 2): the server render (and the identical
        // first hydration paint) uses observationLabelServer — NO market
        // status in the first byte, only "as of <time> (server render)".
        // Once the display-time clock is live, the full label (market
        // status from IST hours at the viewer's clock) takes over.
        const obsLabel = liveClock
          ? observationLabel(observedIso, displayNow)
          : observationLabelServer(observedIso, displayNow);
        if (!obsLabel) {
          return <div aria-hidden="true" style={{ fontSize: 9, fontFamily: 'monospace', marginTop: 10, lineHeight: '14px', height: 28 }} />;
        }
        return (
          <div style={{ fontSize: 9, color: 'var(--text-muted)', fontFamily: 'monospace', marginTop: 10, lineHeight: '14px', height: 28, overflow: 'hidden' }}>
            {obsLabel}
          </div>
        );
      })()}

      {/* 52W range bar — only meaningful once a server observation exists.
          R16 C5: when the metadata exists but the price has not arrived
          yet, the bar's GEOMETRY is reserved (same margin + a 20px slot:
          12px label line + 4px gap + 4px track) so the late fill cannot
          grow the tile (CLS guard, same rationale as the observation
          line above). */}
      {displayPrice !== null && range52w?.high52w !== undefined && range52w?.low52w !== undefined && (
        <div style={{ marginTop: 14 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 9, color: 'var(--text-muted)', fontFamily: 'monospace', marginBottom: 4, lineHeight: '12px' }}>
            <span>52W LOW {range52w?.low52w?.toLocaleString('en-IN')}</span>
            <span>{range52w?.high52w?.toLocaleString('en-IN')} HIGH</span>
          </div>
          <div style={{ height: 4, background: 'var(--bg-secondary)', borderRadius: 2, overflow: 'hidden' }}>
            <div style={{
              height:     '100%',
              borderRadius: 2,
              width: Math.min(100, Math.max(0,
                ((displayPrice - (range52w?.low52w ?? 0)) / ((range52w?.high52w ?? 0) - (range52w?.low52w ?? 0))) * 100
              )) + '%',
              background: 'linear-gradient(90deg, var(--accent-gold), var(--accent-green))',
              transition: 'width 0.5s ease',
            }} />
          </div>
        </div>
      )}
      {displayPrice === null && range52w?.high52w !== undefined && range52w?.low52w !== undefined && (
        <div aria-hidden="true" style={{ marginTop: 14, height: 20 }} />
      )}
    </div>
  );
}