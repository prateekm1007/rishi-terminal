// components/stocksUnified/ScreenerV9Bar.tsx — the 900-stock screener's
// filter and tools bar (stocks-unified-v9 §3: multi-metric sliders, saved
// screens, CSV export, keyboard hints). SERVER-rendered, zero client JS: the
// sliders state the bound they apply, the export link carries the page's own
// parameters, and the lazily loaded ScreenerExtras island attaches the
// behaviour (apply-on-change, saved-screen chips, compare tray, ⌘K palette).
import { SLIDER_MAX_PE, SLIDER_MIN_ROE_TOP, type StocksQuery } from "@/lib/screener/query";
import { ScreenerExtrasLazy } from "./ScreenerExtrasLazy";

interface Props {
  /** The validated server query (URL state). */
  query: Required<StocksQuery>;
  /** The CSV export of exactly this view (same parameters, full universe). */
  exportHref: string;
}

export function ScreenerV9Bar({ query, exportHref }: Props) {
  const bounded = (v: number | null): v is number => v !== null;
  return (
    <section className="su-v9-bar" aria-label="Screen filters and tools" data-su-v9="idle">
      <div className="su-sliders" data-su-sliders>
        <label className="su-slider">
          <span className="su-slider-head">Max P/E <output data-su-out="maxPe">{bounded(query.maxPe) ? `≤ ${query.maxPe}x` : "Any"}</output></span>
          <input type="range" name="maxPe" min={0} max={SLIDER_MAX_PE} step={5} defaultValue={bounded(query.maxPe) ? query.maxPe : SLIDER_MAX_PE} aria-label="Maximum P/E" />
        </label>
        <label className="su-slider">
          <span className="su-slider-head">Min ROE <output data-su-out="minRoe">{bounded(query.minRoe) ? `≥ ${query.minRoe}%` : "0%"}</output></span>
          <input type="range" name="minRoe" min={0} max={SLIDER_MIN_ROE_TOP} step={5} defaultValue={bounded(query.minRoe) ? query.minRoe : 0} aria-label="Minimum ROE" />
        </label>
        {/* Explicitly disabled, with the reason: no feed persists a 52-week range at screener scale yet (C1). */}
        <div className="su-slider su-slider-off">
          <span className="su-slider-head">Max 52W position <output>Unavailable</output></span>
          <input type="range" min={0} max={100} step={10} defaultValue={100} disabled aria-label="Maximum 52-week position" aria-describedby="su-52w-note" />
          <small id="su-52w-note">No observed 52-week range in the screener feed yet.</small>
        </div>
        <a className="su-btn" href="/stocks">Reset filters</a>
        <noscript><small className="su-rail-note">The sliders apply with JavaScript on; the presets, search and sort work without it.</small></noscript>
      </div>
      <div className="su-saved" data-su-saved>
        <span className="su-eyebrow">Saved screens</span>
        <span className="su-saved-list" data-su-saved-list>
          <ScreenerExtrasLazy />
        </span>
        {/* Disabled until the behaviour island is live — never a dead click (the island enables them). */}
        <button type="button" className="su-btn" data-su-saved-add disabled>+ Save current screen</button>
        <a className="su-btn" href={exportHref} download>Export CSV</a>
        <button type="button" className="su-btn" data-su-palette-open aria-haspopup="dialog" disabled>⌘ Jump… <kbd>Ctrl+K</kbd></button>
        <span className="su-keys su-rail-note">Keys: <kbd>/</kbd> search · <kbd>J</kbd><kbd>K</kbd> move · <kbd>Enter</kbd> open · <kbd>Esc</kbd> close</span>
      </div>
    </section>
  );
}
