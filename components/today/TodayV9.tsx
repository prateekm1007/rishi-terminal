// components/today/TodayV9.tsx — today-v9-editorial-intelligence.
//
// SERVER components for the v9 follow-up layer (additive on the v9-delta
// lane, PR #775): the continuity strip's honest SSR zero-state, the
// Mauboussin-style expectations table and the checkpoint finish line.
// The You Call It cards live in #775's own section in TodayPanel; the
// island (TodayInteractions) wires the continuity sync, the copy buttons
// and the reading progress onto this markup. An input that did not
// observe renders its honest empty state — never a placeholder number.

import Link from "next/link";
import { EDITION_LABEL, PROTOTYPE_TAGLINE } from "@/lib/today/v9";
import type { ExpectationRow } from "@/lib/today/v9";

/** "Since you're here" — the edition state strip (v9 directive §5.C): the
 *  edition date, the copy-morning-brief action, the counts of pinned
 *  signals / followed stories / saved theses (painted after hydration by
 *  the island from the SHARED keys; the server renders the honest
 *  zero-state sentence so first paint is never blank), the quick jumps to
 *  the You-Call-It checks, the thesis journal, and the story / news /
 *  numbers / scenario areas. */
export function ContinuityStrip({ editionDate, briefReady = false }: { editionDate?: string; briefReady?: boolean }) {
  return (
    <div aria-live="polite" className="continuity-strip" data-continuity-strip id="continuityStrip">
      {editionDate ? <span className="rt-small mute">{editionDate} edition</span> : null}
      <span data-continuity-summary id="continuitySummary">Edition state: nothing pinned, followed or saved in this browser yet.</span>
      <div className="continuity-actions">
        <a href="#you-call-it">Quick checks</a>
        <a href="#decision-journal">Thesis journal</a>
        <a href="#session-story">Story</a>
        <a href="#news-stream">News</a>
        <a href="#market-rail">Numbers</a>
        <a href="#scenario-lab">Scenario</a>
        {briefReady ? (
          <button type="button" data-copy-brief="continuity" title="Copy the computed 4-line morning brief">
            Copy morning brief
          </button>
        ) : null}
        <button type="button" data-continuity-brief id="continuityBriefBtn">
          My Brief
        </button>
      </div>
    </div>
  );
}

/** "What you'd have to believe" — the story evidence reframed as embedded
 *  expectations. Rows exist ONLY for stories whose instrument the page
 *  observed on the tape; the empty state says so. */
export function ExpectationsTable({ rows }: { rows: ExpectationRow[] }) {
  return (
    <section aria-labelledby="exp-title" className="expectations-box" data-expectations id="expectations-table">
      <span className="eyebrow">EXPECTATIONS INVESTING · REVERSE-ENGINEER THE MOVE</span>
      <h2 id="exp-title">What you&rsquo;d have to believe.</h2>
      <p>
        A share price never reveals one unique investor belief. Each row reframes a story the page verified against its own tape into one plausible embedded
        expectation (illustrative) and the observable that would test it next. These are reading aids, not recommendations.
      </p>
      {rows.length === 0 ? (
        <p className="mute" data-expectations-empty>
          — No story on this render carried a verified instrument association. Nothing is listed rather than invented.
        </p>
      ) : (
        <div aria-label="Scrollable expectations table" className="sc" role="region" tabIndex={0}>
          <table className="exp-table">
            <thead>
              <tr>
                <th>Instrument</th>
                <th>Headline vs. tape</th>
                <th>One plausible expectation (illustrative)</th>
                <th>Next test</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={`${r.instrument}-${r.headline.slice(0, 24)}`}>
                  <td>
                    <strong>{r.instrument}</strong>
                  </td>
                  <td>
                    {r.headline} · <span className={r.tape.includes("−") ? "down" : "up"}>{r.tape}</span>
                    {r.at ? ` (${r.at})` : ""}
                  </td>
                  <td>{r.plausible}</td>
                  <td>
                    {r.nextTest}
                    {r.url ? (
                      <>
                        {" "}
                        <a className="jump-link" href={r.url} rel="noopener noreferrer" target="_blank">
                          Source
                        </a>
                      </>
                    ) : null}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

/** The finish line: the page ends, and says exactly what would make the
 *  next edition worth opening. Checkpoints come from the stories' own
 *  watch-next lines (the page never invents a catalyst). Carries the
 *  locked EDITION_LABEL (the v9 audit fix) beside the edition date. */
export function FinishLine({ editionDate, checkpoints, briefReady }: { editionDate: string; checkpoints: string[]; briefReady: boolean }) {
  return (
    <section aria-labelledby="finish-title" className="finish-line" data-finish-line id="finish-line">
      <div>
        <span className="eyebrow">{EDITION_LABEL} · FINISH LINE · YOU&rsquo;RE CAUGHT UP</span>
        <h2 id="finish-title">That&rsquo;s the {editionDate} edition.</h2>
        <p>No infinite scroll. One screen, several clocks — every figure above carries its own. Everything observed in this snapshot is on this page; come back when one of these concrete checkpoints arrives:</p>
        {checkpoints.length === 0 ? (
          <p className="mute" data-finish-empty>
            — No dated checkpoint reached this render; the next edition&rsquo;s inputs will list theirs.
          </p>
        ) : (
          <ul>
            {checkpoints.map((c) => (
              <li key={c}>
                <b>Checkpoint:</b> {c}
              </li>
            ))}
          </ul>
        )}
      </div>
      <div className="finish-meta">
        <span className="eyebrow">YOUR NEXT STEP</span>
        {briefReady ? (
          <button className="util-btn accent-btn" data-copy-brief="finish" type="button">
            Copy 4-line morning brief
          </button>
        ) : (
          <span className="mute rt-small">The morning brief is unavailable until the page observes its inputs.</span>
        )}
        <a className="util-btn" href="#session-story">
          Revisit the 6-frame storyboard ↑
        </a>
        <span className="mute" style={{ fontSize: 10.5 }}>
          Bookmark a pin or save a thesis above; it will be waiting next session.
        </span>
        {/* v9 directive §1: the edition's version line reads exactly this. */}
        <span className="mute rt-small">
          {EDITION_LABEL} · {PROTOTYPE_TAGLINE}
        </span>
      </div>
    </section>
  );
}
