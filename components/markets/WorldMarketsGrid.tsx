'use client';

import { useLivePrices } from '../../hooks/useLivePrices';
import { useState, useMemo } from 'react';
import { classifyRegime, classifyRegion } from '@/lib/markets/regime';

const WORLD_MARKETS = [
  { label: 'S&P 500',    sym: 'SPX',     region: 'US',     desc: 'US Large Cap' },
  { label: 'Dow Jones',  sym: 'DJI',     region: 'US',     desc: 'US Blue Chip' },
  { label: 'Nasdaq',     sym: 'IXIC',    region: 'US',     desc: 'US Tech' },
  { label: 'DAX',        sym: 'DAX',     region: 'Europe', desc: 'Germany' },
  { label: 'FTSE 100',   sym: 'FTSE',    region: 'Europe', desc: 'UK' },
  { label: 'Hang Seng',  sym: 'HSI',     region: 'Asia',   desc: 'Hong Kong' },
  { label: 'Nifty 50',   sym: 'NIFTY50', region: 'India',  desc: 'India Large Cap' },
  { label: 'Sensex',     sym: 'SENSEX',  region: 'India',  desc: 'India Blue Chip' },
];

const REGIONS = ['US', 'Europe', 'Asia', 'India'];

interface WorldMarketsGridProps {
  activeLens?: 'None' | 'All' | 'Hayek' | 'Friedman' | 'Keynes';
}

export function WorldMarketsGrid({ activeLens = 'None' }: WorldMarketsGridProps) {
  const symbols = useMemo(() => WORLD_MARKETS.map(m => m.sym), []);
  const { prices, loading } = useLivePrices(symbols);
  const [selectedRegion, setSelectedRegion] = useState<string>('All');

  const filtered = selectedRegion === 'All'
    ? WORLD_MARKETS
    : WORLD_MARKETS.filter(m => m.region === selectedRegion);


  // Regime indicators — ONE classifier (`lib/markets/regime`) shared with
  // the region map below. The pre-fix card table and the map table disagreed
  // (five buckets vs three), so a market read "Defensive" on its card and
  // "Neutral" in the map beside it.
  const regimes = useMemo(() => {
    const data: Record<string, ReturnType<typeof classifyRegime>> = {};
    WORLD_MARKETS.forEach(m => {
      const raw = prices[m.sym]?.changePercent24h;
      const change = typeof raw === 'number' && Number.isFinite(raw) ? raw : null;
      data[m.sym] = classifyRegime(change);
    });
    return data;
  }, [prices]);

  // Cross-market correlation
  const correlation = useMemo(() => {
    const obs = (sym: string): number | null => {
      const v = prices[sym]?.changePercent24h;
      return typeof v === 'number' && Number.isFinite(v) ? v : null;
    };
    const us = (['SPX', 'DJI', 'IXIC'].map(obs).filter((v): v is number => v !== null));
    const india = (['NIFTY50', 'SENSEX'].map(obs).filter((v): v is number => v !== null));

    if (us.length === 0 || india.length === 0) {
      return { 'US ↔ India': 'Unavailable', 'US Trend': 'Unavailable', 'India Trend': 'Unavailable' };
    }

    const usAvg = us.reduce((a,b) => a+b, 0) / us.length;
    const indiaAvg = india.reduce((a,b) => a+b, 0) / india.length;

    const corr = usAvg * indiaAvg > 0 ? (Math.abs(usAvg - indiaAvg) < 1 ? 'High' : 'Moderate') : 'Low';

    return {
      'US ↔ India': corr,
      'US Trend': usAvg > 0 ? 'Positive' : 'Negative',
      'India Trend': indiaAvg > 0 ? 'Positive' : 'Negative',
    };
  }, [prices]);

  // Philosopher interpretations
  const philosopherInsights = useMemo(() => {
    const obs = (sym: string): number | null => {
      const v = prices[sym]?.changePercent24h;
      return typeof v === 'number' && Number.isFinite(v) ? v : null;
    };
    const us = (['SPX', 'DJI', 'IXIC'].map(obs).filter((v): v is number => v !== null));
    const india = (['NIFTY50', 'SENSEX'].map(obs).filter((v): v is number => v !== null));

    // AUDIT P0: no static neutral commentary from missing readings —
    // without observed US and India moves, every lens is unavailable.
    if (us.length === 0 || india.length === 0) {
      const unavailable = (title: string, color: string) => ({
        title, color,
        interpretation: 'Unavailable — live index readings are missing.',
        actionable: [] as string[],
      });
      return {
        Hayek: unavailable('Austrian Perspective: Market Signals & Distortions', '#818CF8'),
        Friedman: unavailable('Monetarist Lens: Money Supply, Velocity & Lag Effects', '#34D399'),
        Keynes: unavailable('Keynesian View: Aggregate Demand, Confidence & Policy Response', '#FB923C'),
      };
    }

    const usAvg = us.reduce((a,b) => a+b, 0) / us.length;
    const indiaAvg = india.reduce((a,b) => a+b, 0) / india.length;

    const spxChange = obs('SPX') ?? 0;
    const nasdaqChange = obs('IXIC') ?? 0;

    const globalRiskOn = usAvg > 0.5;
    const globalRiskOff = usAvg < -0.5;

    return {
      Hayek: {
        title: 'Austrian Perspective: Market Signals & Distortions',
        color: '#818CF8',
        interpretation: globalRiskOn
          ? `Markets rising ${usAvg.toFixed(2)}% globally — but is this organic price discovery or central bank liquidity distortion? Watch credit spreads and real yields. If risk assets rally while bonds are bid, suspect intervention. True capital allocation requires market clearing, not perpetual stimulus. India's strength (${indiaAvg > 0 ? '+' : ''}${indiaAvg.toFixed(2)}%) may reflect structural reallocation — but government capex cannot replace private entrepreneurial discovery indefinitely.`
          : globalRiskOff
          ? `Global markets down ${usAvg.toFixed(2)}% — malinvestments being revealed. This is necessary creative destruction. Central banks' instinct will be to 'rescue' markets with rate cuts — a mistake. Let prices clear. Over-leveraged structures must unwind. India's ${indiaAvg < 0 ? 'decline' : 'resilience'} (${indiaAvg > 0 ? '+' : ''}${indiaAvg.toFixed(2)}%) ${indiaAvg < 0 ? 'reflects contagion from global credit cycle' : 'shows domestic demand foundation — but fiscal sustainability matters'}.`
          : `Markets near flat (US ${usAvg > 0 ? '+' : ''}${usAvg.toFixed(2)}%). No directional signal in the observed closes; India (${indiaAvg > 0 ? '+' : ''}${indiaAvg.toFixed(2)}%) is tracking the same flat tape.`,
        actionable: [
          globalRiskOn ? 'Quality over momentum — rising tide lifts all boats, but tide will turn' : 'Zombie companies keep sinking — liquidation does the work',
          'Prefer unleveraged, cash-generative businesses',
          globalRiskOff ? 'This is not a dip to buy — this is price discovery' : 'Be skeptical of narratives that ignore business fundamentals',
          indiaAvg > 1 ? 'India strength is real but government-led — watch private capex for confirmation' : 'India cannot decouple indefinitely from global liquidity cycle',
        ],
      },
      Friedman: {
        title: 'Monetarist Lens: Money Supply, Velocity & Lag Effects',
        color: '#34D399',
        interpretation: globalRiskOn
          ? `US markets up ${usAvg.toFixed(2)}% — consistent with 12-18 month lag from 2023 liquidity injection. Nasdaq (+${nasdaqChange.toFixed(2)}%) leading suggests risk appetite rising. But: watch M2 growth. If rally driven by valuation expansion (multiple re-rating) rather than earnings, it's speculative. India's move (${indiaAvg > 0 ? '+' : ''}${indiaAvg.toFixed(2)}%) may reflect domestic M3 growth at 11%+ — monetary conditions still accommodative despite RBI pause. Inflation risk in 6-9 months if money velocity picks up.`
          : globalRiskOff
          ? `Global selloff (${usAvg.toFixed(2)}%) likely driven by monetary tightening lags catching up. Fed's 2022-23 hikes still transmitting through credit channels. Nasdaq weakness (${nasdaqChange.toFixed(2)}%) confirms long-duration asset repricing. India ${indiaAvg < 0 ? 'not immune' : 'holding up'} (${indiaAvg > 0 ? '+' : ''}${indiaAvg.toFixed(2)}%) — but RBI's policy lag also applies. If US enters recession, India will face headwinds via trade and FII flows, regardless of domestic M3.`
          : `Markets flat (US ${usAvg > 0 ? '+' : ''}${usAvg.toFixed(2)}%). No directional signal in the observed closes; India (${indiaAvg > 0 ? '+' : ''}${indiaAvg.toFixed(2)}%) is flat alongside. Policy-rate commentary is not derived from price action and is not shown.`,
        actionable: [
          'Track M2/M3 growth rates — leading indicator for 12-month forward returns',
          globalRiskOn ? 'Rally sustainable only if backed by earnings growth, not just multiple expansion' : 'Sell rallies if driven by rate-cut hopes alone',
          'In India: favor pricing-power businesses if M3 stays above 10%',
          globalRiskOff ? 'Quality becomes compelling if PE ratios compress below historical avg' : 'Momentum without fundamental support tends to mean-revert',
        ],
      },
      Keynes: {
        title: 'Keynesian View: Aggregate Demand, Confidence & Policy Response',
        color: '#FB923C',
        interpretation: globalRiskOn
          ? `Markets rising ${usAvg.toFixed(2)}% — animal spirits awakening. This is exactly what expansionary policy aims for: wealth effect → consumption → capex → self-reinforcing growth. Nasdaq strength (${nasdaqChange.toFixed(2)}%) signals confidence in future innovation and productivity. India's rally (${indiaAvg > 0 ? '+' : ''}${indiaAvg.toFixed(2)}%) reflects domestic demand stimulus working. Now is NOT the time to withdraw support. Central banks should cut rates pre-emptively to sustain momentum. Fiscal austerity would be self-defeating.`
          : globalRiskOff
          ? `Markets falling ${usAvg.toFixed(2)}% — confidence collapsing. This is the paradox of thrift and liquidity preference in action. If everyone hoards cash simultaneously, aggregate demand craters. Central banks MUST act: cut rates 50bps+ immediately, restart QE if needed. Fiscal policy should step in with targeted spending. India's ${indiaAvg < 0 ? 'decline' : 'resilience'} (${indiaAvg > 0 ? '+' : ''}${indiaAvg.toFixed(2)}%) shows ${indiaAvg < 0 ? 'we are all in same boat — global coordination needed' : 'domestic demand can cushion external shocks IF policy supports it'}.`
          : `Markets neutral (US ${usAvg > 0 ? '+' : ''}${usAvg.toFixed(2)}%). The observed closes are flat; no policy stance is inferred from them. India (${indiaAvg > 0 ? '+' : ''}${indiaAvg.toFixed(2)}%) shows the same flat reading.`,
        actionable: [
          globalRiskOn ? 'Overweight domestic demand proxies — consumption, housing, financials' : 'Rate cuts coming — position in high-quality growth and duration',
          'Infrastructure, renewable energy, and public capex beneficiaries remain core',
          globalRiskOff ? 'Do not panic sell — policy response will stabilize markets' : 'Cyclicals over defensives if policy remains accommodative',
          indiaAvg > 0 ? 'India is proving domestic multiplier works — stay invested' : 'India needs coordinated rate cut + fiscal push to sustain momentum',
        ],
      },
    };
  }, [prices]);

  // W2.5: flow is counted over OBSERVED markets only. `?? 0` used to fold
  // every unobserved market into the "neutral" bucket, so the summary
  // claimed 8 markets priced when only 6 had reported.
  const flowCounts = useMemo(() => {
    const observed = WORLD_MARKETS
      .map(m => prices[m.sym]?.changePercent24h)
      .filter((v): v is number => typeof v === 'number' && Number.isFinite(v));
    return {
      inflows: observed.filter(v => v > 0.5).length,
      outflows: observed.filter(v => v < -0.5).length,
      neutral: observed.filter(v => v >= -0.5 && v <= 0.5).length,
      observed: observed.length,
      total: WORLD_MARKETS.length,
    };
  }, [prices]);
  const { inflows, outflows, neutral, observed: observedMarkets, total: totalMarkets } = flowCounts;

  return (
    <div>
      {/* Region Filter */}
      <div style={{
        display: 'flex',
        gap: 12,
        marginBottom: 24,
        flexWrap: 'wrap'
      }}>
        {['All', ...REGIONS].map(region => (
          <button
            key={region}
            onClick={() => setSelectedRegion(region)}
            style={{
              padding: '8px 16px',
              background: selectedRegion === region
                ? 'rgba(212,175,55,0.15)'
                : 'rgba(255,255,255,0.05)',
              border: selectedRegion === region
                ? '1px solid rgba(212,175,55,0.4)'
                : '1px solid rgba(255,255,255,0.1)',
              borderRadius: 6,
              color: selectedRegion === region ? 'var(--gold)' : 'var(--text-muted)',
              fontSize: 12,
              fontWeight: 600,
              cursor: 'pointer',
              letterSpacing: 0.5,
              transition: 'all 0.2s'
            }}
            onMouseEnter={e => {
              if (selectedRegion !== region) {
                e.currentTarget.style.borderColor = 'rgba(212,175,55,0.2)';
              }
            }}
            onMouseLeave={e => {
              if (selectedRegion !== region) {
                e.currentTarget.style.borderColor = 'rgba(255,255,255,0.1)';
              }
            }}
          >
            {region}
          </button>
        ))}
      </div>

      {/* Markets Grid */}
      <div style={{
        display: 'grid',
        gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))',
        gap: 16,
        marginBottom: 32
      }}>
        {filtered.map(market => {
          const data = prices[market.sym];
          // W2.5: an unobserved change is null — the last price still
          // renders, but no direction, colour or regime is claimed.
          const rawChange = data?.changePercent24h;
          const change = typeof rawChange === 'number' && Number.isFinite(rawChange) ? rawChange : null;
          const isUp = change !== null && change >= 0;
          const regime = regimes[market.sym];

          return (
            <div
              key={market.sym}
              style={{
                background: 'rgba(255,255,255,0.02)',
                border: '1px solid rgba(255,255,255,0.1)',
                borderRadius: 8,
                padding: 20,
                transition: 'all 0.2s'
              }}
              onMouseEnter={e => {
                e.currentTarget.style.borderColor = 'rgba(212,175,55,0.3)';
                e.currentTarget.style.background = 'rgba(255,255,255,0.04)';
              }}
              onMouseLeave={e => {
                e.currentTarget.style.borderColor = 'rgba(255,255,255,0.1)';
                e.currentTarget.style.background = 'rgba(255,255,255,0.02)';
              }}
            >
              <div style={{
                fontSize: 9,
                color: 'var(--text-muted)',
                letterSpacing: 1.5,
                textTransform: 'uppercase',
                marginBottom: 8
              }}>
                {market.region}
              </div>

              <div style={{
                fontSize: 16,
                fontWeight: 700,
                marginBottom: 4
              }}>
                {market.label}
              </div>

              <div style={{
                fontSize: 10,
                color: 'var(--text-muted)',
                marginBottom: 12
              }}>
                {market.desc}
              </div>

              {loading ? (
                <div style={{
                  height: 50,
                  display: 'flex',
                  alignItems: 'center',
                  color: 'var(--text-muted)',
                  fontSize: 11
                }}>
                  Loading...
                </div>
              ) : data ? (
                <>
                  <div style={{
                    fontSize: 24,
                    fontWeight: 700,
                    fontFamily: 'var(--font-mono)',
                    marginBottom: 6
                  }}>
                    {data.price?.toLocaleString('en-US', {
                      minimumFractionDigits: 2,
                      maximumFractionDigits: 2
                    })}
                  </div>
                  <div style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 8,
                    marginBottom: 12
                  }}>
                    <div style={{
                      fontSize: 13,
                      fontWeight: 600,
                      color: change === null ? 'var(--text-muted)' : isUp ? 'var(--success)' : 'var(--danger)'
                    }}>
                      {change === null ? '—' : <>{isUp ? '▲' : '▼'} {Math.abs(change).toFixed(2)}%</>}
                    </div>
                    <div style={{
                      fontSize: 10,
                      color: 'var(--text-muted)'
                    }}>
                      {/* W2.5: an equity index's provider change is its LAST
                          SESSION move, not a rolling 24h — DAX read "24h" on
                          a Monday for a Friday close. The chip names the
                          session and the quote's own as-of date. */}
                      last session{data?.lastUpdated ? ` · ${String(data.lastUpdated).slice(0, 10)}` : ''}
                    </div>
                  </div>

                  {/* Regime & Flow */}
                  <div style={{
                    display: 'flex',
                    gap: 6,
                    flexWrap: 'wrap'
                  }}>
                    <div style={{
                      padding: '4px 8px',
                      background: 'rgba(212,175,55,0.1)',
                      border: '1px solid rgba(212,175,55,0.3)',
                      borderRadius: 4,
                      fontSize: 9,
                      color: regime?.regime === 'Unavailable' ? 'var(--text-muted)' : 'var(--gold)',
                      fontWeight: 600
                    }}>
                      {regime?.regime}
                    </div>
                    {/* W2.5: the flow chip was tinted red for "Sideways" and
                        printed the literal "—" as a flow. It renders only
                        when an observation yields a direction. */}
                    {regime?.flow ? (
                      <div style={{
                        padding: '4px 8px',
                        background: regime.flow.includes('In') ? 'rgba(34,197,94,0.1)' : regime.flow === 'Sideways' ? 'rgba(148,163,184,0.1)' : 'rgba(239,68,68,0.1)',
                        border: regime.flow.includes('In') ? '1px solid rgba(34,197,94,0.3)' : regime.flow === 'Sideways' ? '1px solid rgba(148,163,184,0.3)' : '1px solid rgba(239,68,68,0.3)',
                        borderRadius: 4,
                        fontSize: 9,
                        color: regime.flow.includes('In') ? 'var(--success)' : regime.flow === 'Sideways' ? 'var(--text-muted)' : 'var(--danger)',
                        fontWeight: 600
                      }}>
                        {regime.flow}
                      </div>
                    ) : null}
                  </div>
                </>
              ) : (
                <div style={{
                  color: 'var(--text-muted)',
                  fontSize: 11
                }}>
                  No data
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Philosopher Interpretations */}
      {activeLens !== 'None' && (
        <div style={{ marginBottom: 32 }}>
          <div style={{
            fontSize: 11,
            fontWeight: 700,
            color: 'var(--gold)',
            letterSpacing: 1.5,
            textTransform: 'uppercase',
            marginBottom: 20
          }}>
            🧠 Philosophical Interpretations
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
            {(activeLens === 'All'
              ? [philosopherInsights.Hayek, philosopherInsights.Friedman, philosopherInsights.Keynes]
              : [philosopherInsights[activeLens]]
            ).map((insight) => (
              <div
                key={insight.title}
                style={{
                  background: 'rgba(17,24,39,0.85)',
                  border: `1px solid ${insight.color}30`,
                  borderLeft: `3px solid ${insight.color}`,
                  borderRadius: 12,
                  padding: 24
                }}
              >
                <div style={{
                  fontSize: 13,
                  fontWeight: 700,
                  color: insight.color,
                  marginBottom: 16,
                  display: 'flex',
                  alignItems: 'center',
                  gap: 8
                }}>
                  {insight.title}
                </div>

                <div style={{
                  fontSize: 12,
                  color: 'var(--text-secondary)',
                  lineHeight: 1.8,
                  marginBottom: 20
                }}>
                  {insight.interpretation}
                </div>

                <div style={{
                  fontSize: 10,
                  color: 'var(--text-muted)',
                  letterSpacing: 1,
                  textTransform: 'uppercase',
                  marginBottom: 12,
                  fontWeight: 700
                }}>
                  Actionable Implications
                </div>

                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  {insight.actionable.map((action, i) => (
                    <div
                      key={i}
                      style={{
                        fontSize: 11,
                        color: 'var(--text-secondary)',
                        paddingLeft: 12,
                        borderLeft: `2px solid ${insight.color}40`,
                        lineHeight: 1.6
                      }}
                    >
                      • {action}
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Intelligence Panels */}
      <div style={{
        display: 'grid',
        gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))',
        gap: 20,
        marginTop: 32
      }}>
        {/* Correlation Matrix */}
        <div style={{
          background: 'rgba(255,255,255,0.02)',
          border: '1px solid rgba(255,255,255,0.1)',
          borderRadius: 8,
          padding: 20
        }}>
          <div style={{
            fontSize: 11,
            fontWeight: 700,
            color: 'var(--gold)',
            letterSpacing: 1,
            marginBottom: 16,
            textTransform: 'uppercase'
          }}>
            📊 Cross-Market Correlation
          </div>
          {Object.entries(correlation).map(([key, val]) => (
            <div key={key} style={{
              display: 'flex',
              justifyContent: 'space-between',
              padding: '8px 0',
              borderBottom: '1px solid rgba(255,255,255,0.05)',
              fontSize: 12
            }}>
              <span style={{ color: 'var(--text-muted)' }}>{key}</span>
              <span style={{
                fontWeight: 600,
                color: val === 'High' || val === 'Positive' ? 'var(--success)' :
                       val === 'Low' || val === 'Negative' ? 'var(--danger)' :
                       'var(--gold)'
              }}>
                {val}
              </span>
            </div>
          ))}
        </div>

        {/* Regime Detection */}
        <div style={{
          background: 'rgba(255,255,255,0.02)',
          border: '1px solid rgba(255,255,255,0.1)',
          borderRadius: 8,
          padding: 20
        }}>
          <div style={{
            fontSize: 11,
            fontWeight: 700,
            color: 'var(--gold)',
            letterSpacing: 1,
            marginBottom: 16,
            textTransform: 'uppercase'
          }}>
            🧠 Global Regime Map
          </div>
          {REGIONS.map(region => {
            const regionMarkets = WORLD_MARKETS.filter(m => m.region === region);
            // W2.5: the same classifier the cards use, over the region's
            // OBSERVED moves, with the coverage disclosed.
            const { reading, observed, total, avgChange } = classifyRegion(
              regionMarkets.map(m => prices[m.sym]?.changePercent24h),
            );

            return (
              <div key={region} style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'baseline',
                gap: 8,
                padding: '8px 0',
                borderBottom: '1px solid rgba(255,255,255,0.05)',
                fontSize: 12
              }}>
                <span style={{ color: 'var(--text-muted)' }}>
                  {region}
                  {observed < total ? (
                    <span style={{ fontSize: 9, marginLeft: 6 }}>
                      ({observed}/{total} observed)
                    </span>
                  ) : null}
                </span>
                <span style={{ fontWeight: 600, color: reading.color }}>
                  {avgChange === null
                    ? reading.regime
                    : <>{reading.regime} {avgChange > 0 ? '▲' : avgChange < 0 ? '▼' : '—'} {Math.abs(avgChange).toFixed(2)}%</>}
                </span>
              </div>
            );
          })}
        </div>

        {/* Capital Flow Summary */}
        <div style={{
          background: 'rgba(255,255,255,0.02)',
          border: '1px solid rgba(255,255,255,0.1)',
          borderRadius: 8,
          padding: 20
        }}>
          <div style={{
            fontSize: 11,
            fontWeight: 700,
            color: 'var(--gold)',
            letterSpacing: 1,
            marginBottom: 16,
            textTransform: 'uppercase'
          }}>
            💰 Capital Flow Analysis
          </div>
          <div style={{
            display: 'flex',
            justifyContent: 'space-between',
            padding: '8px 0',
            borderBottom: '1px solid rgba(255,255,255,0.05)',
            fontSize: 12
          }}>
            <span style={{ color: 'var(--text-muted)' }}>
              Inflow Markets
              {observedMarkets < totalMarkets ? (
                <span style={{ fontSize: 9, marginLeft: 6 }}>({observedMarkets}/{totalMarkets} observed)</span>
              ) : null}
            </span>
            <span style={{ fontWeight: 600, color: 'var(--success)' }}>{inflows}</span>
          </div>
          <div style={{
            display: 'flex',
            justifyContent: 'space-between',
            padding: '8px 0',
            borderBottom: '1px solid rgba(255,255,255,0.05)',
            fontSize: 12
          }}>
            <span style={{ color: 'var(--text-muted)' }}>Outflow Markets</span>
            <span style={{ fontWeight: 600, color: 'var(--danger)' }}>{outflows}</span>
          </div>
          <div style={{
            display: 'flex',
            justifyContent: 'space-between',
            padding: '8px 0',
            fontSize: 12
          }}>
            <span style={{ color: 'var(--text-muted)' }}>Neutral</span>
            <span style={{ fontWeight: 600, color: 'var(--text-primary)' }}>{neutral}</span>
          </div>
          {/* W2.5: "Net Global Inflow" over a partial panel contradicted the
              page's own BEARISH mood (live audit: 4 in / 2 out beside a
              25/100 read). The badge is a COUNT over what reported, and it
              refuses the "net" claim while any market is unobserved. */}
          <div style={{
            marginTop: 12,
            padding: 12,
            background: observedMarkets === 0
              ? 'rgba(148,163,184,0.1)'
              : inflows > outflows ? 'rgba(34,197,94,0.1)'
              : outflows > inflows ? 'rgba(239,68,68,0.1)' : 'rgba(148,163,184,0.1)',
            borderRadius: 6,
            fontSize: 11,
            color: observedMarkets === 0
              ? 'var(--text-muted)'
              : inflows > outflows ? 'var(--success)'
              : outflows > inflows ? 'var(--danger)' : 'var(--text-primary)',
            textAlign: 'center',
            fontWeight: 600
          }}>
            {observedMarkets === 0
              ? 'Flow unavailable — no market has reported a move'
              : observedMarkets < totalMarkets
                ? `${inflows} in / ${outflows} out of ${observedMarkets} reported markets (${totalMarkets - observedMarkets} unobserved) — no net-global claim`
                : inflows > outflows ? '🟢 Net Global Inflow' : outflows > inflows ? '🔴 Net Global Outflow' : '⚪ Balanced Flow'}
          </div>
        </div>
      </div>
    </div>
  );
}