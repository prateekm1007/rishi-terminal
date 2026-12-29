'use client';

// P4-SECONDARY-ROUTES: Munger vs Greenblatt conviction per holding. The two
// formulas exist in the scoring engine (lib/scoring/scorers/munger.ts,
// greenblatt.ts) and reach the Lab only through the EXISTING full-verdict
// route GET /api/rishis/[symbol] (the same upgrade the Intelligence tab
// makes — the engine never ships in the bundle). A holding whose verdict set
// did not arrive, is suppressed, or lacks a score renders "not available".
import { useEffect, useState } from 'react';
import { useLanguage } from '@/lib/language';
import { convictionRead, pickConviction, type VerdictLike } from '@/lib/lab/labStory';
import './p4.css';

interface Props {
  symbols: string[];
}

export default function ConvictionDuel({ symbols }: Props) {
  const { t } = useLanguage();
  const [verdicts, setVerdicts] = useState<Record<string, VerdictLike[]>>({});
  const [loadedFor, setLoadedFor] = useState('');
  const key = symbols.join('|');
  const settled = symbols.length === 0 || loadedFor === key;

  useEffect(() => {
    if (symbols.length === 0) return;
    let cancelled = false;
    void (async () => {
      const next: Record<string, VerdictLike[]> = {};
      await Promise.all(symbols.map(async sym => {
        try {
          const res = await fetch(`/api/rishis/${encodeURIComponent(sym)}`, { cache: 'no-store' });
          if (!res.ok) return;
          const data = await res.json();
          if (Array.isArray(data.verdicts)) next[sym] = data.verdicts as VerdictLike[];
        } catch {
          // network failure: the row renders "not available"
        }
      }));
      if (!cancelled) { setVerdicts(next); setLoadedFor(key); }
    })();
    return () => { cancelled = true; };
  }, [key, symbols]);

  return (
    <section aria-labelledby="p4-conviction-title" data-testid="conviction-duel">
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
        <div id="p4-conviction-title" style={{ fontSize: 16, fontWeight: 700 }}>{t('overview.convictionTitle')}</div>
        <span style={{ fontSize: 10, color: 'var(--text-muted)', fontFamily: 'monospace' }}>{settled ? t('overview.convictionSource') : '…'}</span>
      </div>
      <table className="p4-conviction" style={{ marginTop: 12 }}>
        <thead>
          <tr><th>{t('overview.holdings')}</th><th>Munger</th><th>Greenblatt</th><th>{t('overview.convictionRead')}</th></tr>
        </thead>
        <tbody>
          {symbols.map(sym => {
            const c = pickConviction(verdicts[sym]);
            const na = (v: number | null) => <td className={v === null ? 'p4-na' : undefined}>{v === null ? '—' : v}</td>;
            return (
              <tr key={sym}>
                <td>{sym}</td>
                {na(c.munger)}{na(c.greenblatt)}
                <td className={c.available && c.munger !== null && c.greenblatt !== null ? undefined : 'p4-na'}>{convictionRead(c)}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </section>
  );
}
