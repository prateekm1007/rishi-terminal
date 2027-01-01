"use client";

/**
 * The Overview tab (token: pulse-shell-6tab, PR 1 of 3) — the owner-locked
 * editorial landing view. Everything renders from the observed snapshot:
 * the headline/deck/figure titles are COMPUTED by lib/pulse/overviewStory
 * (never hardcoded market claims); the 6-item tape is the same
 * single-snapshot set as the top ticker, reading the ONE observed-percent
 * extraction (#745, lib/pulse/overviewChange); the breadth block keeps
 * A/D ratio (adv ÷ dec) and Advance share (adv ÷ total) as separate
 * labeled truths; the sector count excludes the NIFTY 50 benchmark.
 *
 * v7 editorial pass (token: pulse-v7-overview-editorial): below the
 * storyboard the tab carries the v7 Overview's editorial layer — the
 * principle line, the three-question curiosity rail, the four-node causal
 * chain, the Smart Brevity list with its Copy one-liner, the marginalia
 * toggle, the two separate-scale sentiment boxes, the sector spotlight
 * pills and the morning calibration card. Every question, beat, node
 * value, explanation and option list is COMPUTED by
 * lib/pulse/overviewEditorial.ts from this same snapshot; an unobserved
 * input withholds its clause.
 *
 * Hydration-safe: persisted state (the explored questions, the calibration
 * picks) and the URL's `&spot=` spotlight are read in effects and handlers
 * or from the request's own search params — never from storage during
 * render — so the server byte matches the hydrated tree. The tape items
 * and the chart rows emit the shared DOM contract (`data-inspect`,
 * `data-pin`, focusable `role="button"`) that the desk shell's delegated
 * handlers turn into the inspector and My Brief.
 *
 * The three economist reads render inside a collapsible <details> drawer,
 * labelled SIMULATED PERSONA per the existing conventions — an illustrative
 * read of observed values, not a real person's view and not advice.
 */
import { Fragment, useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { EconomistLens } from "@/components/v81/EconomistLens";
import { LensReads } from "@/components/pulse/LensReads";
import { parseLensKey } from "@/lib/economistLens";
import { OverviewSectorChart } from "@/components/pulse/OverviewSectorChart";
import { Storyboard3 } from "@/components/pulse/Storyboard3";
import { overviewPanels } from "@/lib/pulse/storyboardPanels";
import { lensReads, type LensContext, type LensKey } from "@/lib/pulse/lens";
import {
  brevityBeats,
  breadthMarginalia,
  calibrationQuestions,
  calibrationScore,
  calibrationVerdict,
  causalChain,
  CALIBRATION_STORAGE,
  curiosityQuestions,
  EXPLORED_QUESTIONS_STORAGE,
  oneLiner,
  parseExploredQuestions,
  parseSpotlightMode,
  parseStoredCalibration,
  principleLine,
  sentimentReadings,
  type CalibrationQuestion,
  type CuriosityQuestionId,
  type EditorialBlocks,
  type EditorialSegment,
  type SpotlightMode,
  type StoredCalibration,
} from "@/lib/pulse/overviewEditorial";
import {
  constituentBreadthFace,
  longIstStamp,
  overviewStory,
  quoteChangePct,
  quotePrice,
  sectorBreadthCounts,
  signedPct,
  tapeAsOf,
  tapePct,
  type StoryQuote,
} from "@/lib/pulse/overviewStory";
import "@/app/pulse/pulse-v7-overview.css";

/** The single-snapshot tape — the same six the top ticker carries. The
 *  label doubles as the shared-DOM-contract key (`data-inspect` / `data-pin`). */
const TAPE: ReadonlyArray<{ sym: string; label: string; dp: number; usd?: boolean }> = [
  { sym: "NIFTY50", label: "NIFTY 50", dp: 2 },
  { sym: "SENSEX", label: "SENSEX", dp: 2 },
  { sym: "SPX", label: "S&P 500", dp: 2 },
  { sym: "USD/INR", label: "USD/INR", dp: 4 },
  { sym: "GOLD", label: "GOLD", dp: 2, usd: true },
  { sym: "BTC", label: "BTC", dp: 2, usd: true },
];

function fmtLevel(v: number | null, dp: number, usd?: boolean): string {
  if (v === null) return "—";
  return `${usd ? "$" : ""}${v.toLocaleString("en-IN", { minimumFractionDigits: dp, maximumFractionDigits: dp })}`;
}

/** The slice of the breadth payload the Overview reads (structural — the
 * page passes its live-fetched payload; nothing is invented here). The
 * sector rows carry the open/high/low the close-in-range reads need. */
interface BreadthLike {
  sectors?: Array<{
    sector: string;
    changePct?: number | string | null;
    last?: number | string | null;
    open?: number | string | null;
    high?: number | string | null;
    low?: number | string | null;
  }> | null;
  equityBreadth?: { advances?: number | null; declines?: number | null; unchanged?: number | null } | null;
  breadth?: { advances?: number | null; declines?: number | null; unchanged?: number | null } | null;
  generatedAt?: string | null;
}

export interface OverviewTabProps {
  prices: Readonly<Record<string, StoryQuote>> | null;
  breadth: BreadthLike | null;
  /** The page's ONE block-deal payload (the same object the Deals tab reads). */
  blocks: EditorialBlocks | null;
  mood: { label: string; score: number | null };
  breadthStatus?: string | null;
  /** Optional controlled lens (the createElement test form). Unset: the tab
   *  owns the choice and persists it under economyPlus.activeLens — the
   *  chooser lives inside the lenses drawer (pulse-remove-legacy-board). */
  activeLens?: LensKey;
  lensContext: LensContext;
}

/** Copy text to the clipboard; the textarea + execCommand fallback serves
 *  browsers without the async clipboard API. Handler-only (never in render). */
async function copyText(text: string): Promise<boolean> {
  try {
    if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {}
  try {
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.setAttribute("readonly", "");
    ta.style.position = "fixed";
    ta.style.opacity = "0";
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand("copy");
    document.body.removeChild(ta);
    return ok;
  } catch {
    return false;
  }
}

export function OverviewTab({
  prices,
  breadth,
  blocks,
  mood,
  breadthStatus,
  activeLens: activeLensProp,
  lensContext,
}: OverviewTabProps) {
  const [lensChoice, setLensChoice] = useState<LensKey>("none");
  // The saved lens is read once after mount (never during SSR, so the first
  // byte matches the hydrated tree) and written back on every change.
  useEffect(() => {
    try {
      setLensChoice(parseLensKey(window.localStorage.getItem("economyPlus.activeLens")));
    } catch {}
  }, []);
  useEffect(() => {
    try { window.localStorage.setItem("economyPlus.activeLens", lensChoice); } catch {}
  }, [lensChoice]);
  const activeLens = activeLensProp ?? lensChoice;

  // v7 editorial state — defaults match the server byte; the saved explored
  // questions and calibration picks are read once after mount (never in
  // render), and written only from the handlers below.
  const [explored, setExplored] = useState<CuriosityQuestionId[]>([]);
  const [calibration, setCalibration] = useState<StoredCalibration>({});
  const [margOpen, setMargOpen] = useState(false);
  const [causalIdx, setCausalIdx] = useState(0);
  const [copyStatus, setCopyStatus] = useState("");
  useEffect(() => {
    let cancelled = false;
    queueMicrotask(() => {
      if (cancelled) return;
      try {
        setExplored(parseExploredQuestions(window.localStorage.getItem(EXPLORED_QUESTIONS_STORAGE)));
        setCalibration(parseStoredCalibration(window.localStorage.getItem(CALIBRATION_STORAGE)));
      } catch {}
    });
    return () => { cancelled = true; };
  }, []);

  // The spotlight rides the URL (`&spot=`), so a link can set it and the
  // tab strip's own router state stays the one source (SSR reads the same
  // request params the page's tab does; outside a router context: null).
  const searchParams = useSearchParams();
  const spotlight = parseSpotlightMode(searchParams?.get("spot") ?? null);

  const quote = (sym: string): StoryQuote | null => (prices?.[sym] as StoryQuote | undefined) ?? null;
  const sectors = Array.isArray(breadth?.sectors) ? breadth.sectors : [];
  const story = overviewStory({
    sectors,
    niftyChangePct: quoteChangePct(quote("NIFTY50")),
    spxChangePct: quoteChangePct(quote("SPX")),
  });
  const sectorCounts = sectorBreadthCounts(sectors);

  // The constituent breadth face prefers the NIFTY-50 constituent counts;
  // the sector-index classification is the named fallback basis.
  const breadthFace =
    constituentBreadthFace(breadth?.equityBreadth) ?? constituentBreadthFace(breadth?.breadth);
  const breadthBasis = constituentBreadthFace(breadth?.equityBreadth)
    ? "NIFTY-50 constituents"
    : constituentBreadthFace(breadth?.breadth)
      ? "sector indices"
      : null;
  // v7 McCloud pass: the 3-panel storyboard derives from the same breadth +
  // quotes snapshot (NIFTY 50 benchmark row carries the OHLC the range
  // sketch uses; the commodity trio rides the pulse snapshot fetch).
  const niftyRow = sectors.find((r) => String(r.sector).includes("NIFTY 50"));
  const niftyRange =
    niftyRow && typeof niftyRow.last === "number" && typeof niftyRow.low === "number" && typeof niftyRow.high === "number" && niftyRow.high > niftyRow.low
      ? ((niftyRow.last - niftyRow.low) / (niftyRow.high - niftyRow.low)) * 100
      : null;
  const qChg = (sym: string): number | null => {
    const e = (prices as Record<string, { changePercent24h?: number | null }> | null)?.[sym];
    return typeof e?.changePercent24h === "number" && Number.isFinite(e.changePercent24h) ? e.changePercent24h : null;
  };
  const commodityMove = (
    ["WTI", "SILVER", "GOLD"] as const
  ).map((sym) => ({ name: sym === "WTI" ? "WTI crude" : sym === "SILVER" ? "Silver" : "Gold", changePct: qChg(sym) }))
    .filter((c) => c.changePct !== null)
    .sort((a, b) => Math.abs(b.changePct as number) - Math.abs(a.changePct as number))[0] ?? null;
  const storyboardPanels = overviewPanels({
    nifty: {
      changePct: typeof niftyRow?.changePct === "number" ? niftyRow.changePct : null,
      rangePos: niftyRange,
      low: null,
      high: null,
    },
    constituents: constituentBreadthFace(breadth?.equityBreadth) ?? constituentBreadthFace(breadth?.breadth)
      ? (() => {
          const f = constituentBreadthFace(breadth?.equityBreadth) ?? constituentBreadthFace(breadth?.breadth);
          return { advances: f ? f.advances : null, declines: f ? f.declines : null };
        })()
      : { advances: null, declines: null },
    spxChangePct: qChg("SPX"),
    us10yPct: lensContext.us10yPct,
    commodity: commodityMove,
  });
  const goldPct = quoteChangePct(quote("GOLD"));
  const wtiPct = quoteChangePct(quote("WTI"));
  const spxPct = quoteChangePct(quote("SPX"));
  const dealCount = typeof blocks?.count === "number" ? blocks.count : null;
  const reads = lensReads(lensContext);
  // The dateline stamp is the NEWEST observation time on the tape — never the
  // wall clock (rule 18) and never "now" dressed as an observation (C35).
  // No timestamped observation -> null -> "—".
  const snapshotStamp: string | null = TAPE.reduce<string | null>((best, t) => {
    const q = quote(t.sym);
    const iso: string | null | undefined = q?.observedAt ?? q?.lastUpdated;
    const ms = typeof iso === "string" ? Date.parse(iso) : NaN;
    if (typeof iso !== "string" || !Number.isFinite(ms)) return best;
    const bestMs = best === null ? -Infinity : Date.parse(best);
    return ms > bestMs ? iso : best;
  }, null);

  // ── the v7 editorial layer: every line below is derived from this snapshot ──
  // The Overview receives no crypto analytics feed, so the crypto Fear &
  // Greed reading is never observed on this surface and its box says so.
  const editorial = {
    prices,
    sectors,
    blocks,
    breadth: breadth as { equityBreadth?: BreadthLike["equityBreadth"]; breadth?: BreadthLike["breadth"] } | null,
    moodScore: mood.score,
    us10yPct: lensContext.us10yPct,
    us2yPct: lensContext.us2yPct,
    cryptoFearGreed: null,
  };
  const principle = principleLine(editorial);
  const questions = curiosityQuestions(editorial);
  const nodes = causalChain(editorial);
  const activeNode = nodes[Math.min(causalIdx, nodes.length - 1)];
  const beats = brevityBeats(editorial);
  const sentiment = sentimentReadings(editorial);
  const calQuestions = calibrationQuestions(editorial);
  const calScore = calibrationScore(calQuestions, calibration);

  const markExplored = (id: CuriosityQuestionId) => {
    if (explored.includes(id)) return;
    const next = [...explored, id];
    setExplored(next);
    try { window.localStorage.setItem(EXPLORED_QUESTIONS_STORAGE, JSON.stringify(next)); } catch {}
  };
  const chooseCalibration = (q: CalibrationQuestion, key: string) => {
    // the pick is stored with the derived answer it was given against, so a
    // later snapshot cannot re-score it against a different answer
    const next = { ...calibration, [q.id]: { p: key, a: q.answerKey } };
    setCalibration(next);
    try { window.localStorage.setItem(CALIBRATION_STORAGE, JSON.stringify(next)); } catch {}
  };
  const resetCalibration = () => {
    setCalibration({});
    try { window.localStorage.setItem(CALIBRATION_STORAGE, JSON.stringify({})); } catch {}
  };
  const setSpotlight = (mode: SpotlightMode) => {
    try {
      const params = new URLSearchParams(window.location.search);
      if (mode === "all") params.delete("spot");
      else params.set("spot", mode);
      const qs = params.toString();
      window.history.replaceState(null, "", `${window.location.pathname}${qs ? `?${qs}` : ""}`);
    } catch {}
  };
  const copyOneLiner = async () => {
    const ok = await copyText(oneLiner(editorial));
    setCopyStatus(ok ? "Copied 1-line summary" : "Copy unavailable in this browser");
  };

  const renderSegments = (segments: ReadonlyArray<EditorialSegment>) =>
    segments.map((s, i) => (s.strong ? <strong key={i}>{s.text}</strong> : <Fragment key={i}>{s.text}</Fragment>));

  return (
    <section className="pb-overview" aria-label="Market Pulse overview">
      <div className="pb-dateline">
        <span className="pb-mono">Market Pulse · Overview</span>
        <span className="pb-tag pb-tag-cached">Single Snapshot</span>
        <span className="pb-mute">{longIstStamp(snapshotStamp) ?? "—"}</span>
      </div>
      <h1 className="pb-headline">{story.headline}</h1>
      <p className="pb-deck">{story.deck}</p>

      {/* 6-item single-snapshot tape — matches the top ticker's change channel
          (v7: it sits above the storyboard, as in the locked design). Each cell
          is an inspect target with its pin button as a SIBLING, so no
          interactive control nests inside another. */}
      <div className="pb-tape">
        {TAPE.map((t) => {
          const q = quote(t.sym);
          const level = quotePrice(q);
          const pct = quoteChangePct(q);
          const toneCls = pct === null ? "pb-mute" : pct > 0 ? "pb-up" : pct < 0 ? "pb-down" : "pb-mute";
          const priceText = fmtLevel(level, t.dp, t.usd);
          const pctText = tapePct(pct);
          return (
            <div className="pb-tape-cell" key={t.sym}>
              <div
                className="pb-tape-item"
                data-inspect={t.label}
                tabIndex={0}
                role="button"
                aria-label={`Inspect ${t.label}: ${priceText}, ${pctText}`}
              >
                <p className="pb-tape-name">{t.label}</p>
                <p className="pb-tape-price">{priceText}</p>
                <p className={`pb-tape-chg ${toneCls}`}>{pctText}</p>
                <p className="pb-tape-asof">{tapeAsOf(q?.observedAt ?? q?.lastUpdated) ?? "—"}</p>
              </div>
              <button type="button" className="pin-btn" aria-label={`Pin ${t.label} to My Brief`} data-pin={t.label}>+</button>
            </div>
          );
        })}
      </div>

      {/* v7 McCloud pass: the 3-panel opening rhythm — every statistic and
          sentence computed from the same snapshot the tape renders. */}
      <Storyboard3 label="Morning session in three visual panels" panels={storyboardPanels} />

      {/* v7: the session principle epigram (static copy; its illustration withholds) */}
      <p className="pb-principle-line deep-only">
        <span className="pb-mono">{principle.kicker}</span>
        {principle.text}
      </p>

      {/* v7: the curiosity-gap rail — three questions computed from the snapshot */}
      <section className="pb-curiosity-rail" aria-label="Three open questions in this session">
        <div className="pb-curiosity-head">
          <h2 className="pb-h2">Three questions this session leaves open</h2>
          <span className="pb-mono pb-mute" style={{ fontSize: 11.5 }}>Open any question to jump straight to the evidence</span>
        </div>
        <div className="pb-curiosity-grid" id="curiosityGrid">
          {questions.map((item) => {
            const seen = explored.includes(item.id);
            return (
              <Link
                key={item.id}
                className="pb-curiosity-card"
                href={item.href}
                data-open-q={item.id}
                data-q-observed={item.observed ? "true" : "false"}
                onClick={() => markExplored(item.id)}
              >
                <span className="pb-q-kicker">
                  <span>{item.kicker}</span>
                  {seen ? <span className="pb-q-read">Explored ✓</span> : <span>Open →</span>}
                </span>
                <span className="pb-q-title">{item.title}</span>
                <p className="pb-q-teaser">{item.teaser}</p>
              </Link>
            );
          })}
        </div>
      </section>

      {/* v7: the causal story chain — four nodes, each value from the snapshot */}
      <section className="pb-causal-strip deep-only" id="causalStrip" aria-label="Connect the dots causal chain">
        <div className="pb-causal-head">
          <span className="pb-causal-kicker">Read the Tape in One Thread · Interactive Chain</span>
          <span className="pb-causal-hint">Select any step to see how it connects to the rest of the session</span>
        </div>
        <div className="pb-causal-nodes" id="causalNodes">
          {nodes.map((n, i) => (
            <Fragment key={n.step}>
              {i > 0 ? <span className="pb-causal-arrow" aria-hidden="true">→</span> : null}
              <button
                type="button"
                className={`pb-causal-node ${i === Math.min(causalIdx, nodes.length - 1) ? "active" : ""}`}
                data-causal={i}
                aria-pressed={i === Math.min(causalIdx, nodes.length - 1)}
                onClick={() => setCausalIdx(i)}
              >
                <span className="pb-c-lbl">{n.step}. {n.label}</span>
                <span className={`pb-c-val ${n.toneCls}`}>{n.value}</span>
              </button>
            </Fragment>
          ))}
        </div>
        <div className="pb-causal-explain" id="causalExplain" aria-live="polite">
          <p>
            <strong>Step {activeNode.step}:</strong> {activeNode.explanation}
          </p>
          <Link className="pb-jump" href={activeNode.cta.href}>{activeNode.cta.label}</Link>
        </div>
      </section>

      <div className="pb-split">
        <div className="pb-rule-top">
          <div className="pb-brevity-head">
            <h2 className="pb-h2">What moved the tape — Smart Brevity</h2>
            <button type="button" id="copyOneLinerBtn" className="pb-jump pb-copy-btn" onClick={copyOneLiner}>
              Copy 1-line summary
            </button>
          </div>
          <p className="pb-copy-status" role="status" aria-live="polite">{copyStatus}</p>
          <div className="pb-brevity-list" id="inlineBrevityList">
            {beats.map((beat) => (
              <div key={beat.label} className={`pb-brevity-beat${beat.withheld ? " pb-withheld-beat" : ""}`}>
                <p className="pb-brevity-lead">{beat.label}</p>
                <p>{renderSegments(beat.segments)}</p>
              </div>
            ))}
          </div>

          <div className="pb-cols-3 deep-only" style={{ marginTop: 20, paddingTop: 16, borderTop: "1px solid var(--pb-hair)" }}>
            <div>
              <h3 className="pb-h3">Global divergence</h3>
              <p className="pb-p">
                {spxPct === null
                  ? "The S&P 500 day change is not observed right now."
                  : `S&P 500 ${signedPct(spxPct)} on the observed snapshot.`}{" "}
                <Link className="pb-jump" href="/pulse?tab=global">Divergence chart →</Link>
              </p>
            </div>
            <div>
              <h3 className="pb-h3">Commodities &amp; crypto</h3>
              <p className="pb-p">
                {goldPct === null ? "Gold day change not observed." : `Gold ${signedPct(goldPct)}.`}{" "}
                {wtiPct === null ? "WTI day change not observed." : `WTI ${signedPct(wtiPct)}.`}{" "}
                <Link className="pb-jump" href="/pulse?tab=global&sub=crypto">Crypto desk →</Link>
              </p>
            </div>
            <div>
              <h3 className="pb-h3">Big money moves</h3>
              <p className="pb-p">
                {dealCount === null
                  ? "Block-deal count not observed yet."
                  : `${dealCount} NSE block deal${dealCount === 1 ? "" : "s"} in the latest provider observation.`}{" "}
                <Link className="pb-jump" href="/pulse?tab=deals">Block Deals →</Link>
              </p>
            </div>
          </div>
        </div>

        <aside className="pb-side">
          <h3 className="pb-h3">
            Nifty 50 breadth &amp; mood{" "}
            <button
              type="button"
              className="pb-marg-toggle"
              aria-expanded={margOpen}
              aria-controls="marg-breadth"
              data-marg="marg-breadth"
              onClick={() => setMargOpen((v) => !v)}
            >
              Why it matters
            </button>
          </h3>
          <p className="pb-marg-note" id="marg-breadth" hidden={!margOpen}>
            {breadthMarginalia(editorial)}
          </p>
          {breadthFace === null ? (
            <p className="pb-p">
              No advance/decline observation in the current payload — nothing is estimated. The A/D ratio and
              advance share render when constituent counts land.
            </p>
          ) : (
            <>
              <p className="pb-mute" style={{ fontSize: 13 }}>
                {breadthFace.advances} advancing · {breadthFace.declines} declining · {breadthFace.unchanged} unchanged
              </p>
              {/* C36: the counts above come from ONE named universe. When NSE disclosed no
                  NIFTY-50 constituent counts the face falls back to the sector-index
                  classification — that substitution is stated here, never implied. */}
              {breadthBasis !== null && (
                <p className="pb-kpi-sub" style={{ marginTop: 4 }}>
                  Basis:{" "}
                  {breadthBasis === "sector indices"
                    ? "sector indices (NIFTY-50 constituent counts not disclosed)"
                    : "NIFTY-50 constituents"}
                </p>
              )}
              <div className="pb-breadth-grid">
                <div>
                  <p className="pb-kpi-val">{breadthFace.adRatio === null ? "—" : breadthFace.adRatio.toFixed(2)}</p>
                  <p className="pb-kpi-sub">A/D ratio ({breadthFace.advances} ÷ {breadthFace.declines})</p>
                </div>
                <div>
                  <p className="pb-kpi-val">
                    {breadthFace.advanceShare === null ? "—" : `${Math.round(breadthFace.advanceShare * 100)}%`}
                  </p>
                  <p className="pb-kpi-sub">Advance share ({breadthFace.advances} ÷ {breadthFace.total})</p>
                </div>
              </div>
              <div className="pb-breadth-bar" aria-hidden="true">
                <div className="pb-seg-adv" style={{ width: `${(breadthFace.advances / breadthFace.total) * 100}%` }} />
                <div className="pb-seg-dec" style={{ width: `${(breadthFace.declines / breadthFace.total) * 100}%` }} />
              </div>
              <div className="pb-mono" style={{ display: "flex", justifyContent: "space-between", fontSize: 12 }}>
                <span className="pb-up">Advancing {breadthFace.advances}</span>
                <span className="pb-down">Declining {breadthFace.declines}</span>
              </div>
            </>
          )}

          {/* v7: two separated sentiment mini-bars — each on its own 0–100 scale */}
          <div className="pb-sentiment-box">
            {sentiment.readings.map((r) => (
              <div className="pb-sent-row" key={r.key}>
                <div className="pb-sent-row-head">
                  <span>
                    <strong>{r.label}</strong> <span className="pb-mute">· {r.basis}</span>
                  </span>
                  <span className={`pb-sent-val ${r.toneCls}`}>
                    {r.score === null ? "—" : r.score} / 100
                  </span>
                </div>
                <div
                  className="pb-sent-track"
                  role="img"
                  aria-label={`${r.label} ${r.score === null ? "not observed" : `${r.score} of 100`} on its own 0–100 scale`}
                >
                  <div className={`pb-sent-fill ${r.toneCls}`} style={{ width: `${r.score ?? 0}%` }} />
                </div>
                {r.note ? <p className="pb-sent-note">{r.note}</p> : null}
              </div>
            ))}
            <p className="pb-sent-foot">{sentiment.footnote}</p>
          </div>

          <p className="pb-p" style={{ marginTop: 14, paddingTop: 12, borderTop: "1px solid var(--pb-hair)" }}>
            <strong>
              Market Mood: {mood.score === null ? "—" : `${mood.score} / 100 · ${mood.label}`}
            </strong>
            <br />
            Sectors:{" "}
            {breadth === null ? (
              // No payload is not a zero session (rule 16): the count is withheld, not 0/0.
              "— (no sector observation in the current payload)"
            ) : (
              <>
                <span className="pb-up pb-mono">{sectorCounts.advancing} up</span> ·{" "}
                <span className="pb-down pb-mono">{sectorCounts.declining} down</span>
                {sectorCounts.unobserved > 0 ? (
                  <>
                    {" "}
                    · <span className="pb-mono">{sectorCounts.unobserved} unobserved</span>
                  </>
                ) : null}{" "}
                (NIFTY 50 excluded as benchmark, never counted as a sector).
              </>
            )}
            <br />
            <Link className="pb-jump" href="/pulse?tab=sectors&sort=rangePos" style={{ marginTop: 6 }}>See sector rotation &amp; conviction →</Link>
          </p>
        </aside>
      </div>

      <OverviewSectorChart
        sectors={sectors}
        title={story.chartTitle}
        status={breadthStatus}
        generatedAt={typeof breadth?.generatedAt === "string" ? breadth.generatedAt : null}
        spotlight={spotlight}
        onSpotlightChange={setSpotlight}
      />

      {/* v7: the optional morning calibration — only the questions this snapshot can derive */}
      {calQuestions.length > 0 ? (
        <section className="pb-pulse-check deep-only" id="pulseCheckBox" aria-label="Optional morning tape calibration">
          <div className="pb-pulse-check-head">
            <div>
              <p className="pb-pulse-check-kicker">Morning Calibration · Optional</p>
              <p className="pb-pulse-check-title">
                {calQuestions.length < 3
                  ? `${calQuestions.length} quick read${calQuestions.length === 1 ? "" : "s"} this snapshot can derive — lock the tape into memory before checking the full desks.`
                  : "Three quick reads to lock today's tape into memory before checking the full desks."}
              </p>
            </div>
            <div className="pb-pulse-check-actions">
              <span className="pb-cal-score pb-mono" id="calScoreText">{calScore.text}</span>
              <button type="button" className="pb-jump" id="resetCalBtn" onClick={resetCalibration}>Reset</button>
            </div>
          </div>
          <div className="pb-cal-list" id="calList">
            {calQuestions.map((q) => {
              const verdict = calibrationVerdict(q, calibration);
              return (
                <div className="pb-cal-row" key={q.id}>
                  <p className="pb-cal-q">{q.number}. {q.prompt}</p>
                  <div className="pb-cal-opts" role="group" aria-label={`Question ${q.number} options`}>
                    {q.options.map((o) => (
                      <button
                        key={o.key}
                        type="button"
                        className="pb-pill"
                        data-cal-id={q.id}
                        data-cal-val={o.key}
                        aria-pressed={verdict !== null && calibration[q.id]?.p === o.key}
                        onClick={() => chooseCalibration(q, o.key)}
                      >
                        {o.label}
                      </button>
                    ))}
                  </div>
                  {verdict !== null ? (
                    <p className="pb-cal-feedback">
                      <strong className={verdict === "spot-on" ? "pb-up" : "pb-down"}>{verdict === "spot-on" ? "Spot on." : "Close."}</strong>{" "}
                      {q.explanation}
                      <Link className="pb-jump" href={q.cta.href}>{q.cta.label}</Link>
                    </p>
                  ) : null}
                </div>
              );
            })}
          </div>
        </section>
      ) : null}

      <div className="deep-only">
        <details className="pb-lenses">
          <summary>
            <span>How 3 economic lenses read this tape</span>
            <span className="pb-mono" style={{ fontSize: 12, color: "var(--pb-accent-text)" }}>
              Expand · Simulated personas
            </span>
          </summary>
          <div className="pb-lenses-grid">
            {/* Simulated personas: an illustrative read of observed values —
                not a real person's view and not advice. The chooser lives here,
                beside the reads it reframes (the page-level strip is gone). */}
            <div className="pb-lens-picker">
              <EconomistLens value={activeLens} onChange={setLensChoice} simulated={false} />
            </div>
            <LensReads reads={reads} lens={activeLens} />
          </div>
        </details>
      </div>
    </section>
  );
}
