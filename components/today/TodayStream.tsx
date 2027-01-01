// components/today/TodayStream.tsx — today-v7-unified-intelligence.
//
// SERVER components for the editorial stream: the desk news filter, the
// six-frame lead story, the market transmission explorer, "stories worth
// your time", "the sequence so far", the desk handoff grid and "headlines,
// checked against the tape". Everything is server-rendered from props the
// page's ISR regeneration already computed; the one client island toggles
// the selected frame / path / desk. No fetch, no clock, no storage here.

import Link from "next/link";
import type { LeadStory, Story, TapeCheck } from "@/lib/today/story";
import type { ObservedMove } from "@/lib/today/edition";
import { signedPct } from "@/lib/today/edition";
import { newsFilterView } from "@/lib/today/v9";

/* ── desk filter ─────────────────────────────────────────────────────── */

const DESKS = [
  { key: "market", label: "MARKETS" },
  { key: "finance", label: "FINANCE" },
  { key: "sports", label: "SPORTS" },
] as const;

/** One button per desk that has items today, plus "all desks". The buttons
 *  toggle the news columns (`data-home-news-col`) the bento renders. */
export function DeskNewsFilter({ news }: { news: { market: unknown[]; finance: unknown[]; sports: unknown[] } }) {
  const present = DESKS.filter((d) => (news[d.key]?.length ?? 0) > 0);
  // today-v9 empty-state guard: when every desk is empty the filter strip
  // says so plainly (lib/today/v9 newsFilterView) instead of vanishing.
  if (present.length === 0) {
    return (
      <p className="mute" data-news-filter-empty>
        {newsFilterView("all", 0).message}
      </p>
    );
  }
  if (present.length < 2) return null;
  return (
    <div aria-label="Filter news by desk" className="story-index" role="group" data-news-filter-group>
      <button aria-pressed="true" data-news-filter="all" type="button">
        ALL DESKS
      </button>
      {present.map((d) => (
        <button aria-pressed="false" data-news-filter={d.key} key={d.key} type="button">
          {d.label}
        </button>
      ))}
    </div>
  );
}

/* ── the six-frame lead story ────────────────────────────────────────── */

export function LeadStory({ story }: { story: LeadStory }) {
  return (
    <>
      <h2 className="h" id="lead-heading">
        The lead story: the day&rsquo;s reports, in frames
      </h2>
      <div className="story-sequence" id="session-story" data-lead-story data-supported={story.supported}>
        <div className="story-sequence-head">
          <div>
            <span className="eyebrow">THE LEAD STORY · READ LEFT TO RIGHT</span>
            <h2>{story.title}</h2>
            <p>Each frame adds one piece. Select a frame to see the evidence and the unresolved question.</p>
          </div>
          <span className="tag tag-muted">SEQUENTIAL READ</span>
        </div>
        {story.frames.length > 0 ? (
          <>
            <div aria-label="Frames of the lead story" className="sequence-grid" role="tablist">
              {story.frames.map((f, i) => (
                <button
                  key={f.key}
                  aria-controls="sequence-detail"
                  aria-selected={i === 0}
                  className="sequence-step"
                  data-seq={String(i)}
                  id={`seq-tab-${i}`}
                  role="tab"
                  tabIndex={i === 0 ? 0 : -1}
                  type="button"
                >
                  <span className="step-no">FRAME {f.no}</span>
                  <span className="step-kicker">{f.kicker}</span>
                  <strong>{f.role === "FIRST REPORT" || f.role === "FOLLOW-UP" || f.role === "LATER REPORT" ? f.title : f.role}</strong>
                </button>
              ))}
            </div>
            <div aria-labelledby="seq-tab-0" aria-live="polite" className="sequence-detail" id="sequence-detail" role="tabpanel">
              {story.frames.map((f, i) => (
                <div className="sequence-detail-inner" data-seq-panel={String(i)} hidden={i !== 0} key={f.key}>
                  <div>
                    <span className="detail-label">
                      FRAME {f.no} · {f.role}
                    </span>
                    <h3>{f.title}</h3>
                    <p>
                      {f.body}
                      {f.url ? (
                        <>
                          {" "}
                          <a className="jump-link" href={f.url} rel="noopener noreferrer" target="_blank">
                            Source
                          </a>
                        </>
                      ) : null}
                    </p>
                  </div>
                  <div className="sequence-proof">
                    <strong>WHAT THIS FRAME ESTABLISHES</strong>
                    <small>{f.establishes}</small>
                    <strong style={{ marginTop: 10 }}>WHAT IT DOES NOT ESTABLISH</strong>
                    <small>{f.doesNot}</small>
                  </div>
                </div>
              ))}
            </div>
          </>
        ) : null}
        <p className="mute rt-seq-note" data-lead-note>
          {story.note}
        </p>
      </div>
    </>
  );
}

/* ── the market transmission explorer ────────────────────────────────── */

export interface TransmissionPath {
  key: "oil" | "auto" | "gst";
  tab: string;
  observed: string;
  observedNote: string;
  channel: string;
  channelNote: string;
  missing: string;
  missingNote: string;
  next: string;
  nextNote: string;
  link: string;
  desk: string;
}

export function TransmissionExplorer({ paths }: { paths: TransmissionPath[] }) {
  return (
    <section aria-labelledby="transmission-title" className="transmission-explorer" id="transmission-explorer" data-transmission-explorer>
      <div className="transmission-head">
        <div>
          <span className="eyebrow">EXPLORE A MARKET MECHANISM</span>
          <h2 id="transmission-title">A price move is the beginning of the question.</h2>
        </div>
        <p>Choose a story. Follow the possible transmission path, then see what the current snapshot can and cannot establish.</p>
      </div>
      <div aria-label="Choose a market transmission path" className="transmission-tabs" role="group">
        {paths.map((p, i) => (
          <button aria-pressed={i === 0} data-path={p.key} key={p.key} type="button">
            {p.tab}
          </button>
        ))}
      </div>
      <div aria-live="polite" className="transmission-story" id="transmissionStory">
        {paths.map((p, i) => (
          <div className="transmission-story-row" data-path-panel={p.key} hidden={i !== 0} key={p.key}>
            <div className="transmission-step">
              <span>01 · OBSERVED</span>
              <strong>{p.observed}</strong>
              <p>{p.observedNote}</p>
            </div>
            <div className="transmission-step">
              <span>02 · POSSIBLE CHANNEL</span>
              <strong>{p.channel}</strong>
              <p>{p.channelNote}</p>
            </div>
            <div className="transmission-step">
              <span>03 · NOT ESTABLISHED</span>
              <strong>{p.missing}</strong>
              <p>{p.missingNote}</p>
            </div>
            <div className="transmission-step">
              <span>04 · NEXT CHECK</span>
              <strong>{p.next}</strong>
              <p>{p.nextNote}</p>
              <Link href={p.link}>{p.desk}</Link>
            </div>
          </div>
        ))}
      </div>
      <p className="transmission-footnote">Editorial discipline: a plausible mechanism is not a measured causal effect. This explorer labels what is observed separately from what still needs evidence.</p>
    </section>
  );
}

/* ── stories worth your time ─────────────────────────────────────────── */

function TapeAside({ tape }: { tape: TapeCheck | null }) {
  if (!tape || !tape.observed || tape.changeText === null) {
    return (
      <aside className="story-market" data-story-tape={tape?.observed ? "no-change" : "not-observed"}>
        <span className="eyebrow">TAPE CHECK</span>
        <b>—</b>
        <strong className="num mute">{tape?.observed ? "move not disclosed" : "not observed"}</strong>
        <small>{tape ? `No move for ${tape.instrument} on this page` : "This page tracks no instrument the headline names"}</small>
      </aside>
    );
  }
  const up = tape.changeText.includes("▲");
  return (
    <aside className="story-market" data-story-tape="observed">
      <span className="eyebrow">TAPE CHECK</span>
      {/* the MOVE and its own clock — the level prints once, in the rail's tables */}
      <b>{tape.changeText}</b>
      <strong className={`num ${up ? "up" : "down"}`}>{tape.instrument}</strong>
      <small>{tape.at ? `observed ${tape.at}` : "observation time not disclosed"}</small>
    </aside>
  );
}

export function Stories({ stories }: { stories: Story[] }) {
  return (
    <>
      <h2 className="h" id="story-library">
        Stories worth your time
      </h2>
      {stories.length === 0 ? (
        <p className="mute" data-stories-empty>
          — No stories: the news feeds returned nothing for this render. Nothing is estimated in the meantime.
        </p>
      ) : (
        <div className="g3">
          {stories.map((s) => (
            <article className="st" data-k={s.key} data-story={s.key} data-watch={s.watch} key={s.key}>
              <div className="story-main">
                <h3>{s.title}</h3>
                <p>{s.standfirst}</p>
                <details>
                  <summary>Turn the page</summary>
                  <p>
                    <b>Why it matters.</b> {s.why}
                  </p>
                  <p>
                    <b>The catch.</b> {s.catch}
                  </p>
                  <p>
                    <b>Watch next.</b> {s.watch}
                  </p>
                  <p>
                    <b>Reported.</b> {s.source} · {s.age}
                    {s.url ? (
                      <>
                        {" · "}
                        <a className="jump-link" href={s.url} rel="noopener noreferrer" target="_blank">
                          Source
                        </a>
                      </>
                    ) : null}
                  </p>
                  {/* Skim mode hides the read-through and the confidence limit (the prototype's deep-only block) */}
                  <div className="story-logic deep-only">
                    <div>
                      <b>READ-THROUGH</b>
                      <span>{s.why}</span>
                    </div>
                    <div>
                      <b>CONFIDENCE LIMIT</b>
                      <span>{s.catch}</span>
                    </div>
                  </div>
                </details>
                <label>
                  <input data-f={s.key} type="checkbox" /> Follow this story
                </label>
              </div>
              <TapeAside tape={s.tape} />
            </article>
          ))}
        </div>
      )}
      <h2 className="h">To be continued</h2>
      <p>Follow a story above and it waits here for the next edition.</p>
      <ul className="rt-threads" data-today-threads id="threads">
        <li className="mute">Nothing followed yet.</li>
      </ul>
    </>
  );
}

/* ── the sequence so far ─────────────────────────────────────────────── */

export interface TimelineCell {
  at: string | null;
  iso: string | null;
  label: string;
  /** The print's group, named beside its clock ("15:15 IST · India"). */
  group: string;
  move: ObservedMove;
}

export function SequenceTimeline({ cells }: { cells: TimelineCell[] }) {
  const ordered = [...cells].sort((a, b) => (a.iso ?? "~").localeCompare(b.iso ?? "~"));
  return (
    <>
      <h2 className="h" id="session-timeline">
        The sequence so far
      </h2>
      <div aria-label="Prints in observation order" className="g4" data-sequence-timeline>
        {ordered.length === 0 ? (
          <div>
            <i>not observed</i>
            <span className="n mute">—</span>
            No dated print reached this render.
          </div>
        ) : (
          ordered.slice(0, 4).map((c) => (
            <div key={c.label}>
              <i>
                {c.at ?? "time not disclosed"} · {c.group}
              </i>
              <span className={`n ${c.move.pct === null ? "mute" : c.move.pct > 0 ? "up" : c.move.pct < 0 ? "down" : "mute"}`}>{signedPct(c.move.pct) ?? "—"}</span>
              {c.label}
            </div>
          ))
        )}
      </div>
    </>
  );
}

/* ── the desk handoff ────────────────────────────────────────────────── */

const HANDOFF = [
  { tab: "overview", no: "01 · OVERVIEW", title: "Is the index hiding breadth?", note: "Benchmark snapshot, advance/decline and market mood." },
  { tab: "global", no: "02 · GLOBAL", title: "Which market clock is moving?", note: "World markets, crypto and foreign exchange." },
  { tab: "sectors", no: "03 · SECTORS", title: "Where is relative strength?", note: "Sector positioning, leaders and laggards." },
  { tab: "macro", no: "04 · MACRO & BRIEF", title: "What is the policy backdrop?", note: "Rates, inflation, curve and structural context." },
  { tab: "deals", no: "05 · BLOCK DEALS", title: "Where did large prints occur?", note: "Institutional prints and flow classifications." },
  { tab: "evidence", no: "06 · EVIDENCE", title: "How fresh is each number?", note: "Observed, cached, annual, stale, simulated or withheld." },
] as const;

export function DeskHandoff() {
  return (
    <section aria-labelledby="desk-handoff-title" className="desk-handoff" data-desk-handoff>
      <div className="desk-handoff-head">
        <div>
          <span className="eyebrow">FOLLOW THE EVIDENCE</span>
          <h2 id="desk-handoff-title">Six desks. One connected market.</h2>
        </div>
        <p>Move from the morning narrative to the underlying instrument, sector, macro series or source ledger without losing the thread.</p>
      </div>
      <div className="desk-handoff-grid">
        {HANDOFF.map((h) => (
          <a href={`/pulse?tab=${h.tab}`} key={h.tab}>
            <span>{h.no}</span>
            <b>{h.title}</b>
            <small>{h.note}</small>
          </a>
        ))}
      </div>
    </section>
  );
}

/* ── headlines, checked against the tape ─────────────────────────────── */

export interface CheckedRow {
  subject: string;
  reported: string;
  source: string;
  confirm: string;
  verified: "observed" | "unobserved" | "no-match";
}

export function HeadlinesChecked({ rows }: { rows: CheckedRow[] }) {
  return (
    <>
      <h2 className="h">Headlines, checked against the tape</h2>
      {/* tabIndex: a scrollable region must be keyboard-reachable (axe scrollable-region-focusable) */}
      <div aria-label="Headlines checked against the tape" className="sc" role="region" tabIndex={0}>
        <table className="terminal-table tape-comparison">
          <thead>
            <tr>
              <th>Subject</th>
              <th>What is reported</th>
              <th>What this page can confirm</th>
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 ? (
              <tr>
                <td>—</td>
                <td colSpan={2}>No headline reached this render; nothing is listed rather than invented.</td>
              </tr>
            ) : (
              rows.map((r, i) => (
                <tr data-checked={r.verified} key={`${r.subject}-${i}`}>
                  <td>{r.subject}</td>
                  <td>
                    {r.reported} <small className="mute">({r.source})</small>
                  </td>
                  <td>{r.confirm}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
      <p>
        <Link className="jump-link" href="/news">
          Read the sources
        </Link>
      </p>
    </>
  );
}
