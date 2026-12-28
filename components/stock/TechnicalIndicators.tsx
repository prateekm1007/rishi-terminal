"use client";

import { useState } from "react";
import { useTechnicalData } from "@/hooks/useTechnicalData";

interface Props { symbol: string; }

function InfoTip({ text }: { text: string }) {
  const [show, setShow] = useState(false);
  return (
    <span style={{ position: "relative", display: "inline-flex", alignItems: "center" }}>
      <span
        onMouseEnter={() => setShow(true)}
        onMouseLeave={() => setShow(false)}
        style={{ cursor: "help", color: "var(--text-muted)", fontSize: 13, marginLeft: 6, userSelect: "none" }}
      >&#9432;</span>
      {show && (
        <span style={{
          position: "absolute", left: 20, top: 0, zIndex: 50,
          width: 220, borderRadius: 8, padding: "8px 12px",
          fontSize: 11, color: "#e2e8f0", lineHeight: 1.6,
          background: "#1e293b", border: "1px solid #334155",
          boxShadow: "0 8px 24px rgba(0,0,0,0.5)"
        }}>{text}</span>
      )}
    </span>
  );
}

function ZoneGauge({ value, max, zones }: {
  value: number;
  max: number;
  zones: { from: number; to: number; color: string; label: string }[];
}) {
  const pct = Math.max(0, Math.min(100, (value / max) * 100));
  const W = 400;
  return (
    <div style={{ width: "100%" }}>
      <svg width="100%" height="36" viewBox={`0 0 ${W} 36`} preserveAspectRatio="none">
        {zones.map((z, i) => {
          const x = (z.from / max) * W;
          const w = ((z.to - z.from) / max) * W;
          const r = i === 0 ? "8" : i === zones.length - 1 ? "8" : "0";
          return (
            <rect
              key={i}
              x={x} y={6} width={w} height={24}
              rx={r}
              fill={z.color}
            />
          );
        })}
        {zones.slice(0, -1).map((z, i) => (
          <line key={i}
            x1={(z.to / max) * W} y1={6}
            x2={(z.to / max) * W} y2={30}
            stroke="#0f172a" strokeWidth="2"
          />
        ))}
        <line
          x1={(pct / 100) * W} y1={0}
          x2={(pct / 100) * W} y2={36}
          stroke="white" strokeWidth="3" strokeLinecap="round"
        />
        <circle
          cx={(pct / 100) * W} cy={18}
          r={6} fill="white"
          stroke="#0f172a" strokeWidth="2"
        />
      </svg>
      <div style={{ display: "flex", marginTop: 4 }}>
        {zones.map((z, i) => (
          <span key={i} style={{
            width: `${((z.to - z.from) / max) * 100}%`,
            fontSize: 10, color: "var(--text-muted)",
            textAlign: i === 0 ? "left" : i === zones.length - 1 ? "right" : "center"
          }}>{z.label}</span>
        ))}
      </div>
    </div>
  );
}

function BollingerRange({ upper, middle, lower, price }: {
  upper: number; middle: number; lower: number; price: number;
}) {
  const range = upper - lower || 1;
  const pricePct = Math.max(3, Math.min(97, ((price - lower) / range) * 100));

  return (
    <div style={{ display: "flex", gap: 16, alignItems: "stretch" }}>
      <div style={{ position: "relative", width: 28, height: 140, flexShrink: 0 }}>
        <div style={{
          position: "absolute", inset: 0, borderRadius: 14,
          background: "linear-gradient(to bottom, rgba(239,68,68,0.4), rgba(59,130,246,0.15), rgba(34,197,94,0.4))"
        }} />
        <div style={{
          position: "absolute", left: 0, right: 0, top: "50%",
          height: 1, background: "rgba(148,163,184,0.4)"
        }} />
        <div style={{
          position: "absolute", left: 0, right: 0,
          top: `${100 - pricePct}%`,
          transform: "translateY(-50%)"
        }}>
          <div style={{
            width: 28, height: 10, borderRadius: 5,
            background: "#3b82f6",
            border: "2px solid white",
            boxShadow: "0 0 8px rgba(59,130,246,0.9)"
          }} />
        </div>
      </div>
      <div style={{ display: "flex", flexDirection: "column", justifyContent: "space-between", flex: 1, fontSize: 12 }}>
        <div style={{ display: "flex", justifyContent: "space-between" }}>
          <span style={{ color: "#ef4444" }}>Upper</span>
          <span style={{ color: "#f1f5f9", fontWeight: 700, fontFamily: "monospace" }}>&#8377;{upper.toFixed(0)}</span>
        </div>
        <div style={{ display: "flex", justifyContent: "space-between" }}>
          <span style={{ color: "#94a3b8" }}>Middle (SMA)</span>
          <span style={{ color: "#94a3b8", fontFamily: "monospace" }}>&#8377;{middle.toFixed(0)}</span>
        </div>
        <div style={{ display: "flex", justifyContent: "space-between", padding: "4px 0", borderTop: "1px solid #1e293b", borderBottom: "1px solid #1e293b" }}>
          <span style={{ color: "#3b82f6", fontWeight: 700 }}>&#9658; Price</span>
          <span style={{ color: "#3b82f6", fontWeight: 700, fontFamily: "monospace" }}>&#8377;{price.toFixed(0)}</span>
        </div>
        <div style={{ display: "flex", justifyContent: "space-between" }}>
          <span style={{ color: "#22c55e" }}>Lower</span>
          <span style={{ color: "#f1f5f9", fontWeight: 700, fontFamily: "monospace" }}>&#8377;{lower.toFixed(0)}</span>
        </div>
      </div>
    </div>
  );
}

export function TechnicalIndicators({ symbol }: Props) {
  const { indicators, loading, error, source } = useTechnicalData(symbol);

  const card: React.CSSProperties = {
    background: "#0f172a",
    border: "1px solid #1e293b",
    borderRadius: 12,
    padding: 20
  };
  const label: React.CSSProperties = {
    fontSize: 11, fontWeight: 700, color: "#94a3b8",
    letterSpacing: "0.08em", textTransform: "uppercase"
  };

  if (loading) return (
    <div style={{ ...card, padding: 24 }}>
      <div style={{ height: 20, width: 160, background: "#1e293b", borderRadius: 6, marginBottom: 16 }} />
      {[1,2,3,4,5].map(i => (
        <div key={i} style={{ height: 100, background: "#1e293b", borderRadius: 10, marginBottom: 12 }} />
      ))}
    </div>
  );

  if (error || !indicators) return (
    <div style={card}>
      <h3 style={{ color: "#f1f5f9", fontWeight: 600, marginBottom: 8 }}>Technical Indicators</h3>
      <p style={{ color: "var(--text-muted)", fontSize: 13 }}>OFFLINE — price data unavailable</p>
    </div>
  );

  // C36/C35: a missing indicator is UNAVAILABLE ("—"), never a measured
  // 0 — the old Number(x ?? 0) coercion fabricated RSI 0 / MACD 0 from
  // short histories the engine honestly returns null for.
  const num = (v: number | null | undefined): number | null =>
    typeof v === "number" && Number.isFinite(v) ? v : null;
  const rsi      = num(indicators.rsi);
  const adx      = num(indicators.adx);
  const macdLine = num(indicators.macd);
  const macdSig  = num(indicators.macdSignal);
  const macdHist = num(indicators.macdHistogram);
  const bollU    = num(indicators.bollingerUpper);
  const bollM    = num(indicators.bollingerMiddle);
  const bollL    = num(indicators.bollingerLower);
  const p1d      = num(indicators.priceChange1d);
  const p5d      = num(indicators.priceChange5d);
  const lastP    = num(indicators.lastPrice);
  const volSMA   = num(indicators.volumeSMA);

  const rsiColor  = rsi === null ? "#94a3b8" : rsi < 30 ? "#22c55e" : rsi > 70 ? "#ef4444" : "#60a5fa";
  const rsiLabel  = rsi === null ? "—"
                  : rsi < 30 ? "▲ Oversold — potential buy signal"
                  : rsi > 70 ? "▼ Overbought — potential sell signal"
                  : "● Neutral zone";

  const adxColor  = adx === null ? "#94a3b8" : adx < 20 ? "#94a3b8" : adx < 40 ? "#facc15" : "#22c55e";
  const adxLabel  = adx === null ? "—"
                  : adx < 20 ? "● Weak Trend"
                  : adx < 40 ? "▲ Strong Trend"
                  : "▲▲ Very Strong Trend";

  // Momentum direction reads the histogram sign (line vs signal); the
  // HEADLINE number is the MACD line itself (live audit 2026-12-28,
  // P0-4: the headline previously printed the histogram).
  const macdColor = macdHist === null ? "#94a3b8" : macdHist >= 0 ? "#22c55e" : "#ef4444";
  const macdLabel = macdHist === null ? "—" : macdHist >= 0 ? "▲ Bullish Momentum" : "▼ Bearish Momentum";

  const bollRange = bollU !== null && bollL !== null ? bollU - bollL || 1 : 1;
  const bollPct   = lastP !== null && bollL !== null ? ((lastP - bollL) / bollRange) * 100 : 50;
  const bollLabel = bollU === null || bollM === null || bollL === null || lastP === null ? "—"
                  : bollPct > 80 ? "▲ Near Upper Band — elevated"
                  : bollPct < 20 ? "▼ Near Lower Band — support zone"
                  : "● Mid-Range";

  const fmtVol = (v: number) =>
    v >= 10_000_000 ? `${(v / 10_000_000).toFixed(2)}Cr`
    : v >= 100_000  ? `${(v / 100_000).toFixed(2)}L`
    : v.toLocaleString("en-US");

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>

      {/* Header */}
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
        <h3 style={{ color: "#f1f5f9", fontWeight: 700, fontSize: 17 }}>Technical Indicators</h3>
        <span
          title="Indicators computed from daily candles — not an intraday live feed"
          style={{
            fontSize: 10, fontWeight: 700, color: "#94a3b8",
            background: "rgba(148,163,184,0.12)", border: "1px solid rgba(148,163,184,0.35)",
            padding: "2px 10px", borderRadius: 999, letterSpacing: "0.1em"
          }}>{source ? `${source.toUpperCase()} · DAILY` : "DAILY"}</span>
      </div>

      {/* RSI */}
      <div style={card}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 12 }}>
          <div style={{ display: "flex", alignItems: "center" }}>
            <span style={label}>RSI (14)</span>
            <InfoTip text="Relative Strength Index: below 30 = oversold (possible buy signal), above 70 = overbought (possible sell signal). 30–70 is neutral territory." />
          </div>
          <span style={{ fontSize: 24, fontWeight: 800, color: rsiColor }}>{rsi === null ? "—" : rsi.toFixed(1)}</span>
        </div>
        {rsi !== null ? (
          <ZoneGauge
            value={rsi} max={100}
            zones={[
              { from: 0,  to: 30,  color: "rgba(34,197,94,0.45)",  label: "Oversold (0–30)" },
              { from: 30, to: 70,  color: "rgba(96,165,250,0.25)", label: "Neutral" },
              { from: 70, to: 100, color: "rgba(239,68,68,0.45)",  label: "Overbought (70–100)" },
            ]}
          />
        ) : (
          <p style={{ fontSize: 12, color: "var(--text-muted)" }}>Insufficient history — RSI unavailable.</p>
        )}
        <p style={{ fontSize: 12, fontWeight: 600, color: rsiColor, marginTop: 8 }}>{rsiLabel}</p>
      </div>

      {/* ADX */}
      <div style={card}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 12 }}>
          <div style={{ display: "flex", alignItems: "center" }}>
            <span style={label}>ADX (14)</span>
            <InfoTip text="Average Directional Index measures trend strength (not direction). Below 20 = weak or no trend. 20–40 = strong trend. Above 40 = very strong trend." />
          </div>
          <span style={{ fontSize: 24, fontWeight: 800, color: adxColor }}>{adx === null ? "—" : adx.toFixed(1)}</span>
        </div>
        {adx !== null ? (
          <ZoneGauge
            value={Math.min(adx, 60)} max={60}
            zones={[
              { from: 0,  to: 20, color: "rgba(148,163,184,0.3)", label: "Weak (0–20)" },
              { from: 20, to: 40, color: "rgba(250,204,21,0.35)", label: "Strong (20–40)" },
              { from: 40, to: 60, color: "rgba(34,197,94,0.45)",  label: "Very Strong (40+)" },
            ]}
          />
        ) : (
          <p style={{ fontSize: 12, color: "var(--text-muted)" }}>Insufficient history — ADX unavailable.</p>
        )}
        <p style={{ fontSize: 12, fontWeight: 600, color: adxColor, marginTop: 8 }}>{adxLabel}</p>
      </div>

      {/* MACD */}
      <div style={card}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 8 }}>
          <div style={{ display: "flex", alignItems: "center" }}>
            <span style={label}>MACD (12,26,9)</span>
            <InfoTip text="MACD line above the signal line = bullish momentum building (histogram positive). Below = bearish. The headline figure is the MACD line. Values are computed from daily candles." />
          </div>
          <span style={{ fontSize: 24, fontWeight: 800, color: macdColor }}>{macdLine === null ? "—" : macdLine.toFixed(2)}</span>
        </div>
        <div style={{ display: "flex", justifyContent: "space-between", fontSize: 11, color: "var(--text-muted)" }}>
          <span>Line: <span style={{ color: macdLine === null ? "var(--text-muted)" : macdLine >= 0 ? "#22c55e" : "#ef4444", fontWeight: 600 }}>{macdLine === null ? "—" : macdLine.toFixed(2)}</span></span>
          <span>Signal: <span style={{ color: macdSig === null ? "var(--text-muted)" : macdSig >= 0 ? "#22c55e" : "#ef4444", fontWeight: 600 }}>{macdSig === null ? "—" : macdSig.toFixed(2)}</span></span>
          <span>Histogram: <span style={{ color: macdHist === null ? "var(--text-muted)" : macdHist >= 0 ? "#22c55e" : "#ef4444", fontWeight: 600 }}>{macdHist === null ? "—" : macdHist.toFixed(2)}</span></span>
        </div>
        <p style={{ fontSize: 12, fontWeight: 600, color: macdColor, marginTop: 8 }}>{macdLabel}</p>
      </div>

      {/* Bollinger */}
      <div style={card}>
        <div style={{ display: "flex", alignItems: "center", marginBottom: 14 }}>
          <span style={label}>Bollinger Bands</span>
          <InfoTip text="Shows the normal price range based on volatility. The blue marker shows where the current price sits. Near upper band = potentially stretched. Near lower = potential support." />
        </div>
        {bollU !== null && bollM !== null && bollL !== null && lastP !== null ? (
          <BollingerRange upper={bollU} middle={bollM} lower={bollL} price={lastP} />
        ) : (
          <p style={{ fontSize: 12, color: "var(--text-muted)" }}>Insufficient history — Bollinger bands unavailable.</p>
        )}
        <p style={{ fontSize: 12, fontWeight: 600, color: "#94a3b8", marginTop: 10 }}>{bollLabel}</p>
      </div>

      {/* Price Change + Sparkline */}
      <div style={card}>
        <div style={{ display: "flex", alignItems: "center", marginBottom: 12 }}>
          <span style={label}>Price Change</span>
          <InfoTip text="1-day and 5-day price change, computed from daily candles — may differ from the live quote above." />
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 20 }}>
          <div>
            <p style={{ fontSize: 10, color: "var(--text-muted)", textTransform: "uppercase", letterSpacing: "0.08em", marginBottom: 4 }}>1 Day</p>
            <p style={{ fontSize: 26, fontWeight: 800, color: p1d === null ? "var(--text-muted)" : p1d >= 0 ? "#22c55e" : "#ef4444", lineHeight: 1 }}>
              {p1d === null ? "—" : `${p1d >= 0 ? "+" : ""}${p1d.toFixed(2)}%`}
            </p>
          </div>
          <div>
            <p style={{ fontSize: 10, color: "var(--text-muted)", textTransform: "uppercase", letterSpacing: "0.08em", marginBottom: 4 }}>5 Day</p>
            <p style={{ fontSize: 26, fontWeight: 800, color: p5d === null ? "var(--text-muted)" : p5d >= 0 ? "#22c55e" : "#ef4444", lineHeight: 1 }}>
              {p5d === null ? "—" : `${p5d >= 0 ? "+" : ""}${p5d.toFixed(2)}%`}
            </p>
          </div>
        </div>
        <p style={{ fontSize: 11, color: "var(--text-muted)", marginTop: 8 }}>From daily candles — may differ from the live quote above.</p>
        <div style={{ marginTop: 12, paddingTop: 12, borderTop: "1px solid #1e293b", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <span style={{ fontSize: 11, color: "var(--text-muted)" }}>Avg Volume (20d)</span>
          <span style={{ fontSize: 13, fontWeight: 600, color: "#94a3b8", fontFamily: "monospace" }}>{volSMA === null ? "—" : fmtVol(volSMA)}</span>
        </div>
      </div>

    </div>
  );
}