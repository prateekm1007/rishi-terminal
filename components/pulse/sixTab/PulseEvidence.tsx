'use client';

import { ScrollRegion } from '@/components/pulse/ScrollRegion';

/**
 * PulseEvidence — the locked design's sixth tab: the calm integrity
 * manifesto (zero fabricated win rates — the win-rate/confidence/
 * instance figures render em dashes while the verdicts ledger has no
 * verified forward-return outcomes; the historical-evidence card wall
 * and its internal "ledger outcomes" jargon are gone) plus the crisp
 * 6-state freshness vocabulary every Market Pulse surface uses.
 *
 * The null semantics are pinned by test/pulseHonesty.test.ts (moved
 * WITH this tab from the old page): a null win rate / confidence /
 * instance count renders "—", never a fabricated number.
 *
 * The tracking line carries NO client-side state claim — the ledger's
 * state is a server read (the methodology page owns that wording);
 * here only the ever-true contract is stated: verdicts record day-0
 * baselines, statistics stay dashes until outcomes verify.
 */

const STATES: Array<{ state: string; cls: string; meaning: string; example: string }> = [
  { state: 'LIVE', cls: 'mp-tag-live', meaning: 'Observed within the active session SLA', example: 'A session quote on the tape (NSE transport)' },
  { state: 'CACHED', cls: 'mp-tag-cached', meaning: 'Last observed market print inside the one-week cache window', example: 'Index levels, US Treasury tenors, crypto 12/12' },
  { state: 'ANNUAL OK', cls: 'mp-tag-cached', meaning: 'Annual statistical release inside its yearly cycle', example: 'World Bank GDP, CPI, Reserves, Current Account' },
  { state: 'STALE', cls: 'mp-tag-stale', meaning: 'Past the one-week cache window — never disguised as cached', example: 'India 10Y G-Sec when its observation is months old' },
  { state: 'SIMULATED', cls: 'mp-tag-sim', meaning: 'Illustrative heuristic or simulated-persona commentary', example: 'The sector rotation snapshot, the FX shock slider, the 3 economic lenses' },
  { state: 'UNAVAILABLE', cls: 'mp-tag-mut', meaning: 'No datable source connected — rendered as —', example: 'Monthly CPI/WPI, RBI repo between releases, forex bid/ask spreads' },
];

export function PulseEvidence() {
  return (
    <section className="mp-panel" id="panel-evidence" role="tabpanel" data-mp-tab="evidence">
      <div className="mp-dateline">
        <span className="mp-mono">Data Confidence &amp; Evidence Policy</span>
        <span className="mp-tag mp-tag-cached">Per-Metric Provenance</span>
      </div>
      <h1 className="mp-h1">Every figure owns its own freshness state — never borrowed from a neighbor.</h1>
      <p className="mp-deck">
        The integrity contract for every number on Market Pulse: a value is what its own
        observation says it is, labeled by its own state — one metric never wears a neighbor&apos;s
        badge.
      </p>

      <div className="mp-manifesto">
        <blockquote>
          “Zero fabricated win rates: historical evidence statistics remain withheld until
          verified forward-return outcomes are recorded.”
        </blockquote>
        <p className="mp-small mp-mute">
          Win rate: <strong className="mp-mono">—</strong> · Average forward return:{' '}
          <strong className="mp-mono">—</strong> · Verified instances:{' '}
          <strong className="mp-mono">—</strong>
        </p>
        <p className="mp-small mp-mute">
          Forward-return tracking: each produced verdict on live fundamentals is recorded in the
          verdicts ledger with its day-0 price baseline for forward-return calibration — the
          statistics above stay dashes until those outcomes verify. The ledger&apos;s live state
          renders on the Methodology page&apos;s tracking line.
        </p>
      </div>

      <h2 className="mp-h2">Freshness states used across Market Pulse</h2>
      <ScrollRegion className="mp-table-wrap" label="Market Pulse freshness states table">
        <table className="mp-table">
          <thead>
            <tr><th>State</th><th>Meaning</th><th>Where you see it</th></tr>
          </thead>
          <tbody>
            {STATES.map((s) => (
              <tr key={s.state}>
                <td><span className={`mp-tag ${s.cls}`}>{s.state}</span></td>
                <td>{s.meaning}</td>
                <td className="mp-mute">{s.example}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </ScrollRegion>
      <p className="mp-caption">
        Not investment advice · the Rishi panel is an educational simulation inspired by
        well-known investors, not the real people.
      </p>
    </section>
  );
}
