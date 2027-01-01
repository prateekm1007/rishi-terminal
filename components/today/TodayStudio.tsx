// components/today/TodayStudio.tsx — today-v7-unified-intelligence.
//
// SERVER components for the edition's working end: the oil-shock scenario
// lab, the decision journal, "how to read Rishi Today" and the daily note.
// The scenario is ARITHMETIC over the observed base print (never a
// forecast) and is withheld when no base print exists. The journal and the
// note are browser-local only and say so. Storage is touched only by the
// page's client island, in effects and handlers.

import Link from "next/link";
import { scenarioPrice, SHOCK_DEFAULT, SHOCK_MAX, SHOCK_MIN, SHOCK_STEP } from "@/lib/today/numbers";

export function ScenarioLab({ base, baseAt }: { base: number | null; baseAt: string | null }) {
  const id = "scenario-lab";
  if (base === null) {
    return (
      <section aria-label="Scenario lab" className="explain-lab explain-lab-withheld" id={id} data-scenario-withheld>
        <div className="explain-lab-head">
          <div>
            <span className="eyebrow">EXPLORE THE MECHANISM · NOT A FORECAST</span>
            <h2>What if crude moves another 5%?</h2>
          </div>
        </div>
        <p className="mute">The scenario lab is withheld: no WTI crude base print is observed on this render, so there is no observed level to apply a shock to. Nothing is substituted.</p>
      </section>
    );
  }
  const price = scenarioPrice(base, SHOCK_DEFAULT);
  return (
    <section aria-labelledby="scenario-heading" className="explain-lab" id={id} data-scenario-lab>
      <div className="explain-lab-head">
        <div>
          <span className="eyebrow">EXPLORE THE MECHANISM · NOT A FORECAST</span>
          <h2 id="scenario-heading">What if crude moves another {SHOCK_DEFAULT}%?</h2>
        </div>
        <p>Change one assumption and see the arithmetic update. The page does not invent an equity, inflation or currency response where the required observations are missing.</p>
      </div>
      <div className="explain-grid">
        <div className="scenario-control">
          <span className="scenario-kicker">WTI · BASE PRINT ${base.toFixed(2)}{baseAt ? ` · ${baseAt}` : " · TIME NOT DISCLOSED"}</span>
          <h3>Move the oil price</h3>
          <p>Illustrative percentage shock from the observed base price.</p>
          <input aria-label="Hypothetical change in WTI crude price" data-base={base} data-oil-shock="" id="oilShock" max={SHOCK_MAX} min={SHOCK_MIN} step={SHOCK_STEP} type="range" defaultValue={SHOCK_DEFAULT} />
          <div className="scenario-ticks" aria-hidden="true">
            <span>−{Math.abs(SHOCK_MIN)}%</span>
            <span>0%</span>
            <span>+{SHOCK_DEFAULT}%</span>
            <span>+{SHOCK_MAX}%</span>
          </div>
          <div className="scenario-result" aria-live="polite">
            <div>
              <span className="scenario-kicker">SCENARIO PRICE</span>
              <strong data-oil-price>{price === null ? "—" : `$${price.toFixed(2)}`}</strong>
            </div>
            <span data-oil-move>
              +{SHOCK_DEFAULT.toFixed(1)}% from base
            </span>
          </div>
          <p className="scenario-caveat">
            Arithmetic only: ${base.toFixed(2)} × (1 + selected shock). It is not a price target, forecast or estimate of Nifty / company returns.
          </p>
        </div>
        <div className="transmission-map">
          <h3>Where the shock could travel</h3>
          <div className="channel">
            <span className="channel-n">01</span>
            <div>
              <strong>Import bill &amp; trade balance</strong>
              <small>Higher crude can raise the nominal cost of energy imports. The actual effect depends on volumes, contracts and the rupee.</small>
            </div>
          </div>
          <div className="channel">
            <span className="channel-n">02</span>
            <div>
              <strong>Input costs &amp; margins</strong>
              <small>Transport, aviation, chemicals and other users may face different cost exposures and pass-through ability.</small>
            </div>
          </div>
          <div className="channel">
            <span className="channel-n">03</span>
            <div>
              <strong>Inflation &amp; policy</strong>
              <small>Persistence and pass-through matter more than one quote. Current CPI, WPI and FX readings are not supplied here.</small>
            </div>
          </div>
          <div className="channel">
            <span className="channel-n">04</span>
            <div>
              <strong>Market response</strong>
              <small>Test the next observed data and sector prices. Do not assume the direction or size of an equity response.</small>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

export function DecisionJournal() {
  return (
    <section aria-labelledby="decision-heading" className="decision-studio" id="decision-journal" data-decision-journal>
      <div className="decision-studio-head">
        <div>
          <span className="eyebrow">THINKING IN BETS · YOUR PRIVATE WORKING NOTE</span>
          <h2 id="decision-heading">Write down the view before the outcome.</h2>
          <p>Keep the thesis, your uncertainty and the evidence that would change your mind together. A lucky outcome does not automatically make a good process.</p>
        </div>
        <span className="tag tag-muted">SAVED IN THIS BROWSER</span>
      </div>
      <div className="decision-form">
        <div>
          <label htmlFor="v6Thesis">My current thesis</label>
          <textarea data-view-thesis="" id="v6Thesis" placeholder="What do you think is happening in the market—and over what time horizon?" />
          <div style={{ height: 10 }} />
          <label htmlFor="v6Falsifier">What evidence would make me revise this view?</label>
          <input data-view-falsifier="" id="v6Falsifier" placeholder="A specific price, filing, data release or date—not just a feeling." type="text" />
        </div>
        <div>
          <label htmlFor="v6Probability">My subjective probability</label>
          <div className="decision-confidence">
            <strong data-view-probability-value>50%</strong>
            <small>Move the slider to record how sure you are. This is your estimate, not Rishi&rsquo;s forecast.</small>
            <input data-view-probability="" id="v6Probability" max="100" min="0" step="5" type="range" defaultValue="50" />
          </div>
          <div style={{ height: 10 }} />
          <label htmlFor="v6Horizon">Review this view</label>
          <input data-view-review="" id="v6Horizon" type="date" />
          <div className="decision-buttons">
            <button className="primary" data-view-save="" id="saveView" type="button">
              Save my view
            </button>
            <button data-view-clear="" id="clearViewForm" type="button">
              Clear fields
            </button>
          </div>
          <span aria-live="polite" className="rt-status" id="viewStatus" role="status" />
        </div>
      </div>
      <div className="saved-views">
        <h3>Your previous views</h3>
        <div data-saved-views="" id="savedViewsList">
          <p className="mute rt-small">No saved views in this browser yet.</p>
        </div>
      </div>
    </section>
  );
}

export function HowToRead() {
  return (
    <section aria-label="How to read Rishi Today" className="rail-card rt-how-to-read">
      <span className="eyebrow">HOW TO READ RISHI TODAY · ONE SHARED MARKET PULSE LANGUAGE</span>
      <h3>Three layers. Never blurred.</h3>
      <div className="g3 rt-layers">
        <div>
          <b className="rt-layer-label">OBSERVATION</b>
          <small>What a source reports, with its own timestamp and freshness state.</small>
        </div>
        <div>
          <b className="rt-layer-label">INTERPRETATION</b>
          <small>Why the information might matter, including evidence against the first explanation.</small>
        </div>
        <div>
          <b className="rt-layer-label">SCENARIO</b>
          <small>A reader-controlled assumption. It is not a market forecast or observed result.</small>
        </div>
      </div>
    </section>
  );
}

/** The bottom workspace's daily note. Browser-local, raw string, labelled. */
export function DailyNote() {
  return (
    <div className="rt-daily-note">
      <label htmlFor="j">What will you do today, and what would prove you wrong? Doing nothing counts.</label>
      <textarea className="in wide" data-daily-note="" id="j" rows={4} />
      <div className="rt-note-row">
        <button className="util-btn" data-daily-save="" id="save" type="button">
          Save note
        </button>
        <span className="rt-status" id="msg" role="status" />
      </div>
      <p className="mute rt-small">Saved in this browser only.</p>
    </div>
  );
}

export function PortfolioLabLink() {
  return (
    <Link className="util-btn" href="/lab">
      Open Portfolio Lab
    </Link>
  );
}
