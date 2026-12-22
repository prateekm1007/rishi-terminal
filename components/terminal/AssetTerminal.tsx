/**
 * components/terminal/AssetTerminal.tsx — the universal asset header.
 *
 * Commit 4 (audit 2026-12, P0/P1 — REFACTOR_TODO 'AssetTerminal.tsx'):
 * the universal-terminal architecture (UNIVERSAL_TERMINAL_ARCHITECTURE.md)
 * shipped lib/adapters/* but no consumer: dead-code-inventory.json listed
 * all six adapter modules at zero importers. This component wires them in.
 *
 * Contract:
 * - `asset: UniversalAsset` — the canonical prop (any asset class).
 * - `stock?: Stock` — TEMPORARY backward-compatible overload for callers
 *   that still hold an equity Stock (REFACTOR_TODO's "keep a temporary
 *   backward-compatible stock wrapper"): adaptStock() converts it. When
 *   both are given the explicit asset wins. Remove once the last stock
 *   caller migrates.
 *
 * What renders: a compact identity header (symbol/name/category badge,
 * price + 24h change with the honest null state) and — via
 * buildAssetContext(), the same per-class context block the AI evidence
 * pipeline expects — an expandable "AI Context" disclosure so a human can
 * read exactly what the server-side prompt assembles for this asset.
 *
 * What does NOT render: no chart (AssetPriceChart is already mounted by
 * the per-class detail clients), no verdict (the class-specific guru
 * surfaces own that), no fabricated numbers — every field absent from
 * the adapter output renders '—' (rule 16: absence is never 0.00).
 */
'use client';

import { useState, type ReactNode } from 'react';
import type { UniversalAsset } from '@/lib/types/asset';
import { buildAssetContext } from '@/lib/adapters/assetContext';
import { adaptStock } from '@/lib/adapters/stockAdapter';
import type { Stock } from '@/lib/types';

interface AssetTerminalProps {
  asset?: UniversalAsset;
  /** TEMPORARY back-compat: legacy equity callers may pass a Stock. */
  stock?: Stock;
  children?: ReactNode;
}

const CATEGORY_LABEL: Record<UniversalAsset['category'], string> = {
  stock: 'EQUITY',
  crypto: 'CRYPTO',
  forex: 'FOREX',
  commodity: 'COMMODITY',
  bond: 'BOND',
};

export function AssetTerminal({ asset, stock, children }: AssetTerminalProps) {
  const resolved: UniversalAsset | null = asset ?? (stock ? adaptStock(stock) : null);
  const [showContext, setShowContext] = useState(false);

  if (!resolved) return null;

  const change = resolved.change24h; // null = unobserved (rule 16)
  const changeColor = change == null ? 'var(--text-muted)' : change >= 0 ? '#22C55E' : '#EF4444';
  const categoryLabel = CATEGORY_LABEL[resolved.category] ?? resolved.category.toUpperCase();
  const aiContext = buildAssetContext(resolved);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }} data-testid="asset-terminal">
      <div style={{ display: 'flex', alignItems: 'baseline', gap: 12, flexWrap: 'wrap' }}>
        <span style={{ fontFamily: 'monospace', fontWeight: 800, fontSize: 18, color: '#D4AF37' }}>
          {resolved.symbol}
        </span>
        <span style={{ fontSize: 14, color: '#E2E8F0' }}>{resolved.name}</span>
        <span
          style={{
            fontSize: 9,
            letterSpacing: 1,
            padding: '2px 8px',
            borderRadius: 4,
            border: '1px solid rgba(212,175,55,0.4)',
            color: '#D4AF37',
            fontFamily: 'monospace',
          }}
        >
          {categoryLabel}
        </span>
        <span style={{ fontFamily: 'monospace', fontSize: 16, fontWeight: 700, color: '#E2E8F0' }}>
          {typeof resolved.price === 'number' && Number.isFinite(resolved.price)
            ? resolved.price.toLocaleString('en-US', { maximumFractionDigits: 4 })
            : '—'}
        </span>
        <span style={{ fontFamily: 'monospace', fontSize: 12, color: changeColor }}>
          {change == null ? '— 24h' : `${change >= 0 ? '▲' : '▼'} ${change.toFixed(2)}% 24h`}
        </span>
        <button
          onClick={() => setShowContext(s => !s)}
          style={{
            marginLeft: 'auto',
            background: 'none',
            border: 'none',
            color: 'var(--text-muted)',
            fontSize: 10,
            fontFamily: 'monospace',
            cursor: 'pointer',
            padding: 0,
            textDecoration: 'underline',
          }}
          aria-expanded={showContext}
        >
          {showContext ? 'hide AI context' : 'AI context'}
        </button>
      </div>

      {showContext && (
        <pre
          style={{
            margin: 0,
            padding: 12,
            background: 'rgba(15,23,42,0.6)',
            border: '1px solid rgba(30,41,59,0.8)',
            borderRadius: 8,
            fontFamily: 'monospace',
            fontSize: 11,
            color: '#94A3B8',
            whiteSpace: 'pre-wrap',
            overflowX: 'auto',
          }}
          aria-label="AI evidence context for this asset"
        >
          {aiContext.trim()}
        </pre>
      )}

      {children}
    </div>
  );
}

export default AssetTerminal;
