'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';

// N1 (round 3): receives the server-generated slim index — no seed
// dataset, no engine in the bundle.
import type { SlimStockRow } from '@/lib/scoring/slimIndex';
import { loadPortfolio, addHolding, removeHolding, type PortfolioHolding } from '@/lib/portfolio/index';
import { useLanguage } from '../../lib/language';
import { useLivePrices } from '@/hooks/useLivePrices';
import { summarizePositions, valuePosition } from '@/lib/portfolio/valuation';
import PortfolioXRay from '@/components/portfolio/PortfolioXRay';
import InfoTip from '@/components/lab/InfoTip';
// Defect 6 (founder fix queue 2027-01-01): the LTP column reads the SAME
// quote channel the /stock/[symbol] workspace header reads —
// lib/stockDetail/clientBundle (with its in-flight share, so concurrent
// surfaces dedupe). The movers-session live price stays the basis of
// value/P&L; the two bases are disclosed in the table footnote (C36).
import { fetchStockDetailBundle } from '@/lib/stockDetail/clientBundle';
import { formatIstDate } from '@/lib/priceChartContract';

type InnerTab = 'holdings' | 'xray';

/** The LTP cell's own quote, as the /stock detail header serves it. */
interface DetailLtpQuote {
  ltp: number | null;
  status: string | null;
  source: string | null;
  observedAt: number | null;
}

function formatCurrency(n: number): string {
  // P2-3 (live audit 2026-12-28): the rupee sign everywhere — "Rs " was
  // the one surface still spelling the unit out.
  if (n >= 10000000) return '\u20B9' + (n / 10000000).toFixed(2) + ' Cr';
  if (n >= 100000)   return '\u20B9' + (n / 100000).toFixed(2) + ' L';
  return '\u20B9' + n.toLocaleString('en-IN');
}

function plColor(pl: number): string {
  return pl > 0 ? 'var(--accent)' : pl < 0 ? 'var(--neg-fg)' : 'var(--text-muted)';
}

function scoreColor(s: number): string {
  return s >= 75 ? 'var(--accent)' : s >= 55 ? 'var(--accent)' : 'var(--neg-fg)';
}

interface Props {
  rows: SlimStockRow[];
}

export default function HoldingsTab({ rows }: Props) {
  const rowMap = useMemo(() => new Map(rows.map(r => [r.symbol, r])), [rows]);

  const { t } = useLanguage();
  const [holdings, setHoldings] = useState<PortfolioHolding[]>([]);
  const [innerTab, setInnerTab] = useState<InnerTab>('holdings');

  const [showAdd, setShowAdd] = useState(false);
  const [formSymbol, setFormSymbol] = useState('');
  const [formShares, setFormShares] = useState('');
  const [formAvgPrice, setFormAvgPrice] = useState('');

  // AUDIT 2026-12-27 (M2): the form's "10"/"3500" were PLACEHOLDERS — the
  // state behind them was empty, so clicking Add with the visually-prefilled
  // form failed "Enter valid quantity" (the error named the wrong problem:
  // the quantity the user could SEE was fine; the state was just unset).
  // Opening the form now seeds the visible defaults as real state — what
  // the user sees is what Add submits — and the error message names the
  // actual field when a value is still missing.
  function openAddForm() {
    setFormError('');
    if (formShares.trim() === '') setFormShares('10');
    if (formAvgPrice.trim() === '') setFormAvgPrice('3500');
    setShowAdd(true);
  }
  const [formError, setFormError] = useState('');
  const [formDate, setFormDate] = useState(new Date().toISOString().slice(0,10));

  useEffect(() => {
    setHoldings(loadPortfolio().holdings);
  }, []);

  // Defect 6 (2027-01-01): per-holding detail-bundle quote for the LTP
  // cell — the /stock header's channel. An unavailable bundle leaves the
  // cell at its honest "—" (never the movers price relabeled as a close).
  const [detailQuotes, setDetailQuotes] = useState<Record<string, DetailLtpQuote>>({});
  const [detailDone, setDetailDone] = useState(false);
  useEffect(() => {
    if (holdings.length === 0) return;
    let cancelled = false;
    setDetailDone(false);
    void (async () => {
      const next: Record<string, DetailLtpQuote> = {};
      await Promise.all(holdings.map(async h => {
        try {
          const res = await fetchStockDetailBundle(h.symbol, '1Y');
          if (!res.ok) return;
          next[h.symbol] = {
            ltp: res.bundle.quote.ltp,
            status: res.bundle.quote.status,
            source: res.bundle.quote.source,
            observedAt: res.bundle.quote.observed_at,
          };
        } catch {
          // the channel's own failure: the cell renders "—" — no fallback
          // to a different basis (C36: one number per concept).
        }
      }));
      if (cancelled) return;
      setDetailQuotes(next);
      setDetailDone(true);
    })();
    return () => { cancelled = true; };
  }, [holdings]);

  const symbols = useMemo(() => holdings.map(h => h.symbol), [holdings]);
  const { prices, loading } = useLivePrices(symbols);

  const enriched = useMemo(() => {
    return holdings.map(h => {
      const row = rowMap.get(h.symbol) ?? null;
      const hookPrice = prices[h.symbol]?.price;
      // PR-O (consultant 2026-12-26): the buy price is NOT a price. This line
      // used to be `hookPrice > 0 ? hookPrice : h.avgPrice`, which turned a
      // missing quote into ₹2,000 current value and 0.00% return.
      const v = valuePosition({ shares: h.shares, avgPrice: h.avgPrice, quotePrice: hookPrice ?? null });
      // W3.1r: null consensus (seed/no-verdict) is unknown — render '—',
      // never a fabricated 0 score.
      const score = row?.consensus ?? null;

      return {
        ...h, row, score,
        invested: v.costBasis,
        current: v.marketValue,
        pl: v.unrealizedPnL,
        plPct: v.returnPct,
        priced: v.priced,
      };
    });
  }, [holdings, prices, rowMap]);

  const totals = useMemo(() => {
    // PR-O: a partial total is not a total — summarizePositions returns null
    // market value unless every position carries a quote.
    return summarizePositions(holdings.map(h => ({
      symbol: h.symbol, shares: h.shares, avgPrice: h.avgPrice,
      quotePrice: prices[h.symbol]?.price ?? null,
    })));
  }, [enriched]);

  function handleAdd() {
    setFormError('');
    let sym = formSymbol.trim().toUpperCase();

    // If user typed a company name, try to resolve to a unique symbol
    if (!rowMap.has(sym)) {
      const q = formSymbol.trim().toLowerCase();
      if (q.length >= 2) {
        const hits = rows.filter(st => {
          const nm = st.name.toLowerCase();
          return nm === q || nm.includes(q);
        });
        if (hits.length === 1) sym = hits[0].symbol;
      }
    }
    const shares = parseFloat(formShares);
    const avgPrice = parseFloat(formAvgPrice);

    if (!rowMap.has(sym)) { setFormError('Symbol not found in database'); return; }
    if (!shares || shares <= 0) { setFormError('Enter a share quantity (shares must be a positive number)'); return; }
    if (!avgPrice || avgPrice <= 0) { setFormError('Enter an average buy price (price must be a positive number)'); return; }

    addHolding({ symbol: sym, shares, avgPrice, addedDate: formDate ? new Date(formDate).toISOString() : new Date().toISOString() });
    setHoldings(loadPortfolio().holdings);

    setFormSymbol('');
    setFormShares('');
    setFormAvgPrice('');
    setFormDate(new Date().toISOString().slice(0,10));
    setShowAdd(false);
  }

  function handleRemove(symbol: string) {
    removeHolding(symbol);
    setHoldings(loadPortfolio().holdings);
  }

  const inputStyle: React.CSSProperties = {
    padding: '8px 12px',
    background: 'rgba(15,23,42,0.8)',
    border: '1px solid rgba(212,175,55,0.3)',
    borderRadius: 6,
    color: 'var(--text-primary)',
    fontSize: 13,
    fontFamily: 'monospace',
    width: '100%',
  };

  const btnGold: React.CSSProperties = {
    padding: '8px 20px',
    background: 'rgba(212,175,55,0.15)',
    border: '1px solid rgba(212,175,55,0.4)',
    borderRadius: 6,
    color: 'var(--accent)',
    fontSize: 12,
    fontFamily: 'monospace',
    cursor: 'pointer',
    letterSpacing: 1,
  };


  return (
    <div>
      {/* Inner tab bar */}
      <div style={{ display: 'flex', gap: 0, borderBottom: '1px solid rgba(30,41,59,0.8)', marginBottom: 24 }}>
        {(['holdings', 'xray'] as InnerTab[]).map(t => (
          <button
            key={t}
            onClick={() => setInnerTab(t)}
            style={{
              padding: '10px 24px',
              fontSize: 12,
              fontFamily: 'monospace',
              background: 'transparent',
              border: 'none',
              borderBottom: innerTab === t ? '2px solid #D4AF37' : '2px solid transparent',
              color: innerTab === t ? 'var(--accent)' : 'var(--text-muted)',
              cursor: 'pointer',
              textTransform: 'uppercase',
              letterSpacing: 1,
            }}
          >
            {t === 'holdings' ? 'Holdings' : 'X-Ray'}
          </button>
        ))}
      </div>

      {innerTab === 'holdings' && (
        <div>
          {/* Summary row */}
          {holdings.length > 0 && (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 12, marginBottom: 24 }}>
              {[
                { label: 'Invested', value: formatCurrency(totals.totalCost) },
                {
                  label: 'Current Value',
                  value: totals.totalMarketValue === null
                    ? (totals.partial ? `${totals.pricedCount} of ${totals.pricedCount + totals.unpricedCount} priced` : 'Unavailable')
                    : formatCurrency(totals.totalMarketValue),
                  color: totals.totalMarketValue === null ? 'var(--text-muted)' : undefined,
                },
                {
                  label: 'Total P&L',
                  value: totals.totalUnrealizedPnL === null ? '—' : formatCurrency(totals.totalUnrealizedPnL),
                  color: totals.totalUnrealizedPnL === null ? 'var(--text-muted)' : plColor(totals.totalUnrealizedPnL),
                },
                {
                  label: 'Return',
                  value: totals.totalReturnPct === null ? '—' : totals.totalReturnPct.toFixed(2) + '%',
                  color: totals.totalReturnPct === null ? 'var(--text-muted)' : plColor(totals.totalReturnPct),
                  tip: 'CAGR',
                },
              ].map(m => (
                <div key={m.label} style={{ padding: 16, background: 'rgba(15,23,42,0.6)', borderRadius: 8, border: '1px solid rgba(30,41,59,0.8)' }}>
                  <div style={{ fontSize: 10, color: 'var(--text-muted)', letterSpacing: 1, marginBottom: 6 }}>{(m as any).tip ? <InfoTip term={(m as any).tip} icon={true}>{m.label}</InfoTip> : m.label}</div>
                  <div style={{ fontSize: 18, fontWeight: 700, color: (m as any).color ?? 'var(--text-primary)', fontFamily: 'monospace' }}>
                    {m.value}
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* Add button */}
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
            <div style={{ fontSize: 13, color: 'var(--text-muted)' }}>
              {loading ? 'Fetching prices…' : `${holdings.length} position${holdings.length !== 1 ? 's' : ''}`}
            </div>
            <button onClick={() => (showAdd ? setShowAdd(false) : openAddForm())} style={btnGold}>
              {showAdd ? '× Cancel' : '+ Add Position'}
            </button>
          </div>

          {/* Add form */}
          {showAdd && (
            <div style={{ padding: 20, background: 'rgba(212,175,55,0.05)', border: '1px solid rgba(212,175,55,0.2)', borderRadius: 8, marginBottom: 20 }}>
              <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr 1fr 1fr auto', gap: 12, alignItems: 'end' }}>
                <div>
                  <div style={{ fontSize: 10, color: 'var(--text-muted)', marginBottom: 6, letterSpacing: 1 }}>{t("holdings.symbol")}</div>
                  <input value={formSymbol} onChange={e => setFormSymbol(e.target.value.toUpperCase())} placeholder="e.g. TCS" list="holdings-stocks-list" autoComplete="off" style={inputStyle} />
                  <datalist id="holdings-stocks-list">
                    {rows.map(s => (
                      <option key={s.symbol} value={s.symbol}>{s.symbol} — {s.name}</option>
                    ))}
                  </datalist>
                </div>
                <div>
                  <div style={{ fontSize: 10, color: 'var(--text-muted)', marginBottom: 6, letterSpacing: 1 }}>{t("holdings.shares")}</div>
                  <input value={formShares} onChange={e => setFormShares(e.target.value)} placeholder="10" type="number" style={inputStyle} />
                </div>
                <div>
                  <div style={{ fontSize: 10, color: 'var(--text-muted)', marginBottom: 6, letterSpacing: 1 }}>{t("holdings.avgPrice")}</div>
                  <input value={formAvgPrice} onChange={e => setFormAvgPrice(e.target.value)} placeholder="3500" type="number" style={inputStyle} />
                </div>
                <div>
                  <div style={{ fontSize: 10, color: 'var(--text-muted)', marginBottom: 6, letterSpacing: 1 }}>{t("holdings.purchaseDate")}</div>
                  <input type="date" value={formDate} onChange={e => setFormDate(e.target.value)} style={inputStyle} />
                </div>
                <button onClick={handleAdd} style={{ ...btnGold, whiteSpace: 'nowrap' }}>Add</button>
              </div>
              {formError && <div style={{ marginTop: 8, fontSize: 12, color: 'var(--neg-fg)' }}>{formError}</div>}
            </div>
          )}

          {/* Empty state */}
          {holdings.length === 0 && (
            <div style={{ padding: 48, textAlign: 'center', border: '1px dashed rgba(212,175,55,0.2)', borderRadius: 8 }}>
              <div style={{ color: 'var(--text-muted)', marginBottom: 16 }}>No positions yet. Add your first holding.</div>
              <button onClick={openAddForm} style={btnGold}>+ Add First Position</button>
            </div>
          )}

          {/* Holdings table */}
          {holdings.length > 0 && (
            <>
            <div style={{ overflowX: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
                <thead>
                  <tr style={{ borderBottom: '1px solid rgba(30,41,59,0.8)' }}>
                    {['Symbol', 'Shares', 'Avg Price', 'LTP', 'Invested', 'Current', 'P&L', 'P&L %', 'Score', ''].map(h => (
                      <th key={h} style={{ padding: '10px 12px', textAlign: 'left', fontSize: 10, color: 'var(--text-muted)', letterSpacing: 1, fontWeight: 600, whiteSpace: 'nowrap' }}>
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {enriched.map(h => (
                    <tr key={h.symbol} style={{ borderBottom: '1px solid rgba(30,41,59,0.4)' }}>
                      <td style={{ padding: '12px 12px' }}>
                        <Link href={`/stock/${h.symbol}`} style={{ color: 'var(--accent)', textDecoration: 'none', fontWeight: 700, fontFamily: 'monospace' }}>
                          {h.symbol}
                        </Link>
                        <div style={{ fontSize: 10, color: 'var(--text-muted)', marginTop: 2 }}>{h.row?.name ?? '—'}</div>
                      </td>
                      <td style={{ padding: '12px 12px', fontFamily: 'monospace', color: 'var(--text-primary)' }}>{h.shares.toLocaleString()}</td>
                      <td style={{ padding: '12px 12px', fontFamily: 'monospace', color: 'var(--text-primary)' }}>{h.avgPrice.toLocaleString('en-IN')}</td>
                      <td style={{ padding: '12px 12px', fontFamily: 'monospace', color: 'var(--text-primary)' }}>
                        {(() => {
                          // Defect 6 (2027-01-01): the LTP cell reads the
                          // detail-bundle quote — the same number and basis
                          // the /stock/[symbol] header shows — with its
                          // provenance labelled per row (C34/C36).
                          const detailQuote = detailQuotes[h.symbol];
                          if (!detailDone) return '…';
                          if (!detailQuote || detailQuote.ltp === null) return '—';
                          return (
                            <div>
                              <div>{detailQuote.ltp.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</div>
                              <div style={{ fontSize: 9, color: 'var(--text-muted)', marginTop: 2, whiteSpace: 'nowrap' }}>
                                {[
                                  detailQuote.status,
                                  'last daily close',
                                  detailQuote.source,
                                  detailQuote.observedAt === null ? null : formatIstDate(detailQuote.observedAt),
                                ].filter(Boolean).join(' · ')}
                              </div>
                            </div>
                          );
                        })()}
                      </td>
                      <td style={{ padding: '12px 12px', fontFamily: 'monospace', color: 'var(--text-secondary)' }}>{formatCurrency(h.invested)}</td>
                      <td style={{ padding: '12px 12px', fontFamily: 'monospace', color: 'var(--text-primary)' }}>{h.current === null ? 'Unavailable' : formatCurrency(h.current)}</td>
                      <td style={{ padding: '12px 12px', fontFamily: 'monospace', color: h.pl === null ? 'var(--text-muted)' : plColor(h.pl), fontWeight: 600 }}>{h.pl === null ? '—' : formatCurrency(h.pl)}</td>
                      <td style={{ padding: '12px 12px', fontFamily: 'monospace', color: h.plPct === null ? 'var(--text-muted)' : plColor(h.plPct), fontWeight: 600 }}>{h.plPct === null ? '—' : h.plPct.toFixed(2) + '%'}</td>
                      <td style={{ padding: '12px 12px' }}>
                        <span style={{ fontFamily: 'monospace', fontWeight: 700, color: h.score === null ? 'var(--text-muted)' : scoreColor(h.score) }}>
                          {h.score === null ? '—' : h.score}
                        </span>
                      </td>
                      <td style={{ padding: '12px 12px' }}>
                        <button onClick={() => handleRemove(h.symbol)} style={{ background: 'none', border: 'none', color: 'var(--text-muted)', cursor: 'pointer', fontSize: 14 }} title="Remove">×</button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {/* C36 (defect 6): the table's two price bases are DISCLOSED, never
                silently mixed — the LTP cell is the /stock detail channel's
                delayed daily close; Current/P&L are the live session price. */}
            <div style={{ marginTop: 8, fontSize: 10, color: 'var(--text-muted)' }}>
              LTP: last daily close (delayed snapshot) — the same quote the /stock page header shows.
              Current value and P&L: live session price — a different, fresher snapshot, never mixed into one figure.
            </div>
            </>
          )}
        </div>
      )}

      {innerTab === 'xray' && (
        <PortfolioXRay
          holdings={holdings.map(h => ({ symbol: h.symbol, shares: h.shares, avgPrice: h.avgPrice }))}
          prices={prices}
        />
      )}
    </div>
  );
}
