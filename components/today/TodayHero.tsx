// components/today/TodayHero.tsx — today-v7-unified-intelligence.
//
// SERVER components for the computed edition's top: "the tape, at a glance"
// (four figures, each with its own observation time), the reading route with
// the Skim / Deep control, and "the session in three observations". Every
// sentence arrives precomputed from lib/today/edition — nothing here
// interprets data, and nothing is typed in from the prototype.

import Link from "next/link";
import type { Edition, OpeningSpread } from "@/lib/today/edition";
import type { MicroSpreadSpec, MicroZeroSpec } from "@/lib/today/v9";
import { PinButton } from "./TodayShell";

/** The v9 hairline micro-diagram: a one-line magnitude visual (aria-hidden)
 *  under a cell's big number — the number itself prints right above it. */
function MicroDiagram({ spec }: { spec: MicroZeroSpec | MicroSpreadSpec }) {
  if (spec.kind === "zero") {
    if (spec.widthPct === null) return null;
    return (
      <div aria-hidden="true" className="v9-micro-zero">
        <span className="v9-micro-zero-tick" />
        <span
          className="v9-micro-zero-bar"
          style={spec.up ? { left: "50%", width: `${spec.widthPct}%` } : { right: "50%", width: `${spec.widthPct}%` }}
        />
      </div>
    );
  }
  if (spec.lowWidthPct === null && spec.highWidthPct === null) return null;
  return (
    <div aria-hidden="true" className="v9-micro-spread">
      {spec.lowWidthPct !== null ? (
        <span className="v9-micro-spread-low" style={{ right: "50%", width: `${spec.lowWidthPct}%` }} />
      ) : null}
      <span className="v9-micro-zero-tick" />
      {spec.highWidthPct !== null ? (
        <span className="v9-micro-spread-high" style={{ left: "50%", width: `${spec.highWidthPct}%` }} />
      ) : null}
    </div>
  );
}

/** The Pulse pin id behind a glance figure, when it has one (stocks do not). */
const PIN_ID: Record<string, string> = { "NIFTY 50": "NIFTY 50", SENSEX: "SENSEX", "BANK NIFTY": "BANK NIFTY", "S&P 500": "S&P 500", GOLD: "GOLD", SILVER: "SILVER", "WTI Crude": "WTI", Bitcoin: "BTC" };

export function TodayGlance({ edition }: { edition: Edition }) {
  return (
    <aside className="hero-snapshot" data-today-glance aria-label="The tape, at a glance">
      <div className="rail-eyebrow">THE TAPE, AT A GLANCE</div>
      <div className="hero-stats">
        {edition.stats.map((s) => {
          const pin = PIN_ID[s.label];
          return (
            <div className="hero-stat" data-hero-stat data-observed={s.observed ? "yes" : "no"} key={s.label}>
              <span>
                {s.label}
                {pin ? <PinButton id={pin} label={s.label} /> : null}
              </span>
              <b className={`num ${s.tone}`}>{s.big}</b>
              <small>
                {s.observed ? (
                  <>
                    {s.level ? `${s.level} · ` : ""}
                    {s.small}
                  </>
                ) : (
                  s.small
                )}
              </small>
            </div>
          );
        })}
      </div>
      <p className="snapshot-note">One screen, several clocks. Prices retain their own observation times; the readings are not treated as simultaneous.</p>
    </aside>
  );
}

/** Four in-page anchors in the prototype's order, plus the Skim / Deep
 *  segmented control (aria-pressed; the preference is shared with Market
 *  Pulse). The server renders Deep as pressed; the island applies the
 *  reader's saved preference on hydration. */
export function ReadingRoute() {
  return (
    <div aria-label="A useful way through today’s edition" className="reading-route" data-reading-route>
      <span className="reading-route-title">A useful way through today&rsquo;s edition</span>
      <div className="route-links">
        <a href="#session-story"><span className="route-num">01</span> The story</a>
        <a href="#news-stream"><span className="route-num">02</span> What changed</a>
        <a href="#market-rail"><span className="route-num">03</span> The numbers</a>
        <a href="#scenario-lab"><span className="route-num">04</span> Test a view</a>
      </div>
      <span aria-label="Reading depth" className="seg-toggle today-depth-toggle" role="group">
        <button aria-pressed="false" data-depth-btn="skim" id="todayDepthSkim" type="button">
          Skim
        </button>
        <button aria-pressed="true" className="active" data-depth-btn="deep" id="todayDepthDeep" type="button">
          Deep
        </button>
      </span>
    </div>
  );
}

export function OpeningSpread({
  opening,
  micro,
}: {
  opening: OpeningSpread;
  micro?: { centre: MicroZeroSpec; edges: MicroSpreadSpec; outside: MicroZeroSpec };
}) {
  const cell = (key: "centre" | "edges" | "outside") => {
    const c = opening[key];
    return (
      <article className="opening-cell" data-opening-cell={key}>
        <span className="eyebrow">{c.eyebrow}</span>
        <span className={`big-num ${c.tone}`}>{c.big}</span>
        {micro ? <MicroDiagram spec={micro[key]} /> : null}
        <h3>{c.title}</h3>
        <p>{c.body}</p>
      </article>
    );
  };
  return (
    <section aria-labelledby="opening-title" className="opening-spread" id="opening-spread" data-opening-spread>
      <div className="opening-spread-head">
        <div>
          <span className="eyebrow">THE SESSION IN THREE OBSERVATIONS</span>
          <h2 id="opening-title">{opening.title}</h2>
        </div>
        <p>One snapshot · different market clocks · no inferred breadth</p>
      </div>
      <div className="opening-grid">
        {cell("centre")}
        {cell("edges")}
        {cell("outside")}
      </div>
      <div className="opening-foot">
        <span data-opening-can>
          <b>What we can say:</b> {opening.canSay.length > 0 ? opening.canSay.join("; ") + "." : "nothing numeric yet — no sourced observation reached this render."}
        </span>
        <span data-opening-cannot>
          <b>What we cannot say:</b> {opening.cannotSay.join("; ")}.
        </span>
      </div>
      <p className="mute rt-opening-note">
        Breadth, when it loads, is shown by the Market Mood card in the numbers rail with its own source and state.
        <Link href="/pulse?tab=overview" className="jump-link"> Open Market Pulse →</Link>
      </p>
    </section>
  );
}
