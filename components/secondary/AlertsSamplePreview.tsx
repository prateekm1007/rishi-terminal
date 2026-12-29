'use client';

// P4-SECONDARY-ROUTES: the anonymous /alerts view — a clearly-labelled
// SAMPLE of the alert rules the server really offers (lib/alerts/kinds; no
// invented kind such as an intraday VWAP rule), plus a Sign-In CTA. Nothing
// here is active: thresholds and the macro yield render "—" because no price
// or yield is hard-coded, and the alerts page carries no live-yield feed
// (none was added — the task allows one only if a feed already exists here).
import Link from 'next/link';
import { useLanguage } from '@/lib/language';
import { describeMacroRule, describeSampleRule, formatRupeeThreshold, SAMPLE_LABEL, SAMPLE_RULES_LABEL, type ReplayDraft } from '@/lib/alerts/sampleRules';
import './p4.css';

interface Props {
  /** Registry-checked by the page (resolveTickerSymbol); null renders "—". */
  sampleSymbol: string | null;
  /** P4-SECONDARY-ROUTES: the selected STOCK bar's symbol + close handed off by
   * Bar Replay (parseReplayDraft on the page). null → the plain sample view. */
  replayDraft?: ReplayDraft | null;
}

const card = { padding: '16px 20px', background: 'var(--bg-surface)', border: '1px solid var(--border)', borderRadius: 12 } as const;
const small = { fontSize: 13, color: 'var(--text-secondary)' } as const;
const heading = { fontSize: 16, fontWeight: 700, margin: '24px 0 12px' } as const;

export default function AlertsSamplePreview({ sampleSymbol, replayDraft = null }: Props) {
  const { t } = useLanguage();
  // With a Replay hand-off the two price SAMPLE rules carry the bar's own
  // symbol and close (the number the bars feed produced — never a made-up
  // price); without one they keep "—" exactly as before.
  const symbol = replayDraft?.symbol ?? (sampleSymbol ?? '');
  const threshold = replayDraft?.threshold ?? null;
  const rules = [
    describeSampleRule({ kind: 'price_above', symbol, threshold }),
    describeSampleRule({ kind: 'price_below', symbol, threshold }),
    describeMacroRule('US 10Y', 15, null),
  ].filter((r): r is string => r !== null);
  // The Sign-In CTA must not lose the hand-off: after signing in the page
  // re-reads the same query and prefills the form.
  const signInHref = replayDraft
    ? `/auth/signin?next=${encodeURIComponent(`/alerts?symbol=${encodeURIComponent(replayDraft.symbol)}&price=${encodeURIComponent(String(replayDraft.threshold))}`)}`
    : '/auth/signin?next=/alerts';

  return (
    <section aria-labelledby="alerts-sample-heading" data-testid="alerts-sample">
      <div style={{ marginTop: 24, ...card }}>
        <span className="p4-sample-tag">{SAMPLE_LABEL}</span>
        <p style={{ ...small, margin: '8px 0 0' }}>{SAMPLE_RULES_LABEL}</p>
      </div>
      <h2 id="alerts-sample-heading" style={heading}>{t('alerts.sampleTitle')}</h2>
      <p style={small}>{t('alerts.sampleBody')}</p>
      <ul className="p4-sample">
        {rules.map((rule) => (
          <li key={rule}><span className="p4-sample-tag" style={{ marginRight: 8 }}>{SAMPLE_LABEL}</span>{rule}</li>
        ))}
      </ul>
      {replayDraft && (
        <p className="p4-replay-draft" data-replay-draft={replayDraft.symbol} style={small}>
          {t('alerts.fromReplay')} · {replayDraft.symbol} · {formatRupeeThreshold(replayDraft.threshold)}
        </p>
      )}
      <p style={{ ...card, marginTop: 24 }}>
        <Link href={signInHref} style={{ color: 'var(--gold)' }}>{t('alerts.signInCta')}</Link>
      </p>
    </section>
  );
}
