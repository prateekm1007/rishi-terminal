"use client";

/**
 * USD/INR shock slider (v8.1 §4.C). Every number is calculated from the
 * slider position and the published Currency Sensitivity Matrix
 * (lib/pulse/fxShock.ts); results are labelled HEURISTIC because the
 * matrix is an editorial per-1% estimate, not a fitted model.
 */
import { useMemo, useState } from "react";
import { Badge, Hint, Tile } from "@/components/v81/Bento";
import { pctOrDash } from "@/lib/storybook/facts";
import { FX_SHOCK_RANGE, fxShock, type FxSensitivity } from "@/lib/pulse/fxShock";
import { ScrollRegion } from './ScrollRegion';

export function FxShockSlider({ matrix, baseUsdInr, baseObservedAt }: { matrix: readonly FxSensitivity[]; baseUsdInr: number | null; baseObservedAt?: string | null }) {
  const [shock, setShock] = useState(0);
  const r = useMemo(() => fxShock(matrix, shock, baseUsdInr), [matrix, shock, baseUsdInr]);
  const top = useMemo(() => [...r.impacts].sort((a, b) => b.impactPct - a.impactPct), [r]);
  return (
    <Tile>
      <div className="row" style={{ marginBottom: 6 }}>
        <h2>Interactive FX Impact — USD/INR shock</h2>
        <Badge tone={shock === 0 ? "nt" : shock > 0 ? "am" : "em"}>{pctOrDash(r.shockPct, 1)}</Badge>
      </div>
      <label htmlFor="fx-shock" className="ks">
        {r.baseUsdInr === null
          ? "USD/INR level not observed right now — sector impacts below use the published matrix only"
          : `Base USD/INR ${r.baseUsdInr.toFixed(4)}${baseObservedAt ? ` (observed ${baseObservedAt.slice(11, 16)} UTC)` : ""} → shocked level ${r.shockedUsdInr?.toFixed(4)}`}
      </label>
      <input
        id="fx-shock"
        type="range"
        min={FX_SHOCK_RANGE.min}
        max={FX_SHOCK_RANGE.max}
        step={FX_SHOCK_RANGE.step}
        value={r.shockPct}
        onChange={(e) => setShock(Number(e.target.value))}
        aria-valuetext={`USD/INR ${pctOrDash(r.shockPct, 0)}`}
      />
      <div className="ks mono" style={{ fontSize: 11 }}>
        {FX_SHOCK_RANGE.min}% … 0 … +{FX_SHOCK_RANGE.max}% · positive = rupee weaker
      </div>
      <ScrollRegion label="FX shock sector impacts" style={{ marginTop: 8 }}>
        <table className="tbl" style={{ minWidth: 420 }}>
          <thead>
            <tr>
              <th>Sector</th>
              <th className="r">Estimated earnings impact</th>
              <th>Read</th>
            </tr>
          </thead>
          <tbody>
            {top.map((i) => (
              <tr key={i.sector}>
                <td>
                  <strong>{i.sector}</strong>
                </td>
                <td className={`r ${i.direction === "tailwind" ? "pos" : i.direction === "headwind" ? "neg" : "muted"}`}>{pctOrDash(i.impactPct)}</td>
                <td>
                  <Badge tone={i.direction === "tailwind" ? "em" : i.direction === "headwind" ? "rd" : "nt"}>
                    {i.direction === "tailwind" ? "Tailwind" : i.direction === "headwind" ? "Headwind" : "Neutral"}
                  </Badge>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </ScrollRegion>
      <Hint>
        HEURISTIC — impacts scale each sector&apos;s published ±1% INR sensitivity (editorial estimate) linearly with the slider. They are not measured elasticities and not a forecast.
      </Hint>
    </Tile>
  );
}
