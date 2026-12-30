'use client';

// components/dashboard/p1/EconomistLens.tsx — P1-GLOBAL-COMMAND.
//
// The Economist Lens Switch: a tiny CLIENT toggle (Hayek · Friedman · Keynes)
// that swaps a two-sentence macro read built by the PURE lib/today/lensRead
// from the live macro payload the parent (HomeMarketCards) already fetched —
// no fetch here, ever (no third fetcher). The read is a SIMULATED illustrative
// persona description of live data, labelled with the SimulatedPersonaChip;
// it is never a real person's view and never advice.
//
// v88 Today hierarchy (founder order 2026-12-30): the lens is the page's
// LAST titled section ("anchored lowest", v8.8 spec §02) — a labelled region
// whose title and purpose line come from the `today` catalog. The persona
// chip and the two disclosure sentences below stay verbatim (English
// literals, like the read itself: a server panel the render pins mount bare).

import { useState } from 'react';
import SimulatedPersonaChip from '@/components/shared/SimulatedPersonaChip';
import { LENSES, lensRead, type LensInput, type LensKey } from '@/lib/today/lensRead';
import { TodayHeading } from '@/components/dashboard/p1/TodayHeading';

export function EconomistLens({ input }: { input: LensInput }) {
  const [lens, setLens] = useState<LensKey>('hayek');
  const read = lensRead(lens, input);
  return (
    <section className="p1-lens" data-p1-lens data-p1-lens-active={lens} aria-labelledby="today-heading-economist-lens">
      <TodayHeading id="today-heading-economist-lens" title="today.economistLens" purpose="today.economistLensPurpose" />
      <div className="p1-lens-bar">
        {LENSES.map(({ key, name }) => (
          <button
            key={key}
            type="button"
            className="p1-lens-btn"
            aria-pressed={lens === key}
            onClick={() => setLens(key)}
          >
            {name}
          </button>
        ))}
        <SimulatedPersonaChip />
      </div>
      <p className="p1-lens-read">{read.sentences[0]} {read.sentences[1]}</p>
      <p className="p1-tile-attr">Simulated illustrative persona read of live macro data — a description of observed values, not a real person’s view and not advice.</p>
    </section>
  );
}
