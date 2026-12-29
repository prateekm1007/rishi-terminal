'use client';

// P4-SECONDARY-ROUTES: the anonymous /alerts view — a clearly-labelled
// SAMPLE of the alert rules the server really offers (lib/alerts/kinds; no
// invented kind such as an intraday VWAP rule), plus a Sign-In CTA. Nothing
// here is active: thresholds and the macro yield render "—" because no price
// or yield is hard-coded, and the alerts page carries no live-yield feed
// (none was added — the task allows one only if a feed already exists here).
import Link from 'next/link';
import { useLanguage } from '@/lib/language';
import { describeMacroRule, describeSampleRule, SAMPLE_LABEL, SAMPLE_RULES_LABEL } from '@/lib/alerts/sampleRules';
import './p4.css';

// P4_ALERTS_REPLAY_MARKER: "set an alert from a Replay bar" arrives in a
// later phase — intentionally NOT built here.
export const P4_ALERTS_REPLAY_MARKER = 'replay-bar-alert:later-phase';

interface Props {
  /** Registry-checked by the page (resolveTickerSymbol); null renders "—". */
  sampleSymbol: string | null;
}

const card = { padding: '16px 20px', background: 'var(--bg-surface)', border: '1px solid var(--border)', borderRadius: 12 } as const;
const small = { fontSize: 13, color: 'var(--text-secondary)' } as const;
const heading = { fontSize: 16, fontWeight: 700, margin: '24px 0 12px' } as const;

export default function AlertsSamplePreview({ sampleSymbol }: Props) {
  const { t } = useLanguage();
  const symbol = sampleSymbol ?? '';
  const rules = [
    describeSampleRule({ kind: 'price_above', symbol, threshold: null }),
    describeSampleRule({ kind: 'price_below', symbol, threshold: null }),
    describeMacroRule('US 10Y', 15, null),
  ].filter((r): r is string => r !== null);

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
      <p style={{ ...card, marginTop: 24 }}>
        <Link href="/auth/signin?next=/alerts" style={{ color: 'var(--gold)' }}>{t('alerts.signInCta')}</Link>
      </p>
    </section>
  );
}
