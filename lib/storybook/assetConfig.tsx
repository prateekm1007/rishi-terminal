// P2-STORYBOOK-DOCK: PURE per-asset config for the Storybook v4 shell and the
// Advisor Dock. No React, no I/O, no clock — every table is data the shell
// reads. Accents/badges are the task's exact values (pinned by
// test/p2StoryboardDock.storybook.test.ts).
//
// Persona honesty (constitution "Core"): the dock lists the class's own
// simulated personas AND the 21 canonical Rishis. The chat route
// (/api/chat) resolves persona ids ONLY against the canonical registry
// (lib/chat/personas — client-safe); a class guru such as "Satoshi Bodhi"
// or "Bill Gross" is NOT in that registry, so sending it would 400. The
// config therefore carries `chatId` per persona: the registry id the route
// resolves, or null when the persona is a page lens only. Nothing is mapped
// to a different Rishi — a reply relabelled as another persona would be a lie.
import { resolvePersonaId } from '@/lib/chat/personas';
import { PERSONA_DISPLAY } from '@/lib/chat/registryDisplay';
import { CRYPTO_GURUS } from '@/lib/gurus/crypto';
import { COMMODITY_GURUS } from '@/lib/gurus/commodity';
import { FOREX_MACRO_RISHIS } from '@/lib/forex/roster';
import type { Timeframe } from '@/lib/stockDetail/indicatorSeries';
import { DEFAULT_COMMODITY_TIMEFRAME, isCommodityTimeframe, type CommodityTimeframe } from '@/lib/commodityDetail/constants';

export type StorybookAsset = 'stocks' | 'crypto' | 'forex' | 'commodities' | 'bonds';
export const STORYBOOK_ASSETS: readonly StorybookAsset[] = ['stocks', 'crypto', 'forex', 'commodities', 'bonds'];

export interface AssetAccent { accent: string; badge: string; inkLight: string }
export const ASSET_ACCENTS: Record<StorybookAsset, AssetAccent> = {
  stocks: { accent: '#00d07a', badge: 'COMPANY BIOGRAPHY', inkLight: '#047857' },
  crypto: { accent: '#f59e0b', badge: 'CYCLE ARENA', inkLight: '#92400e' },
  forex: { accent: '#60a5fa', badge: 'CURRENCY TUG-OF-WAR', inkLight: '#1e40af' },
  commodities: { accent: '#eab308', badge: 'WORLD FORCES BOARD', inkLight: '#854d0e' },
  bonds: { accent: '#a78bfa', badge: 'GRAVITY MACHINE', inkLight: '#5b21b6' },
};

export type StorybookTimeframe = '1D' | '1W' | '1M' | '6M' | '1Y' | '5Y' | 'MAX';
export interface TimeframePill { id: string; label: string; disabled: boolean; note: string | null }
/** 10m is a P3 (Bar Replay) pill — disabled here; the rest drive the page's
 *  EXISTING /api/history path through hooks/usePriceHistory (same ids). */
export const STORYBOOK_TIMEFRAMES: readonly TimeframePill[] = [
  { id: '1D', label: '1D', disabled: false, note: null },
  { id: '1W', label: '1W', disabled: false, note: null },
  { id: '1M', label: '1M', disabled: false, note: null },
  { id: '6M', label: '6M', disabled: false, note: null },
  { id: '1Y', label: '1Y', disabled: false, note: null },
  { id: '5Y', label: '5Y', disabled: false, note: null },
  { id: 'MAX', label: 'MAX', disabled: false, note: null },
];
export const DEFAULT_TIMEFRAME: StorybookTimeframe = '1M';
export function isStorybookTimeframe(id: string): id is StorybookTimeframe {
  return STORYBOOK_TIMEFRAMES.some((p) => p.id === id && !p.disabled);
}

export type FeedCategory = 'News' | 'Filings' | 'Earnings' | 'Dividend' | 'Macro' | 'On-Chain' | 'Sentiment';
export const FEED_FILTERS: Record<StorybookAsset, readonly string[]> = {
  stocks: ['All', 'Filings', 'Earnings', 'Dividend'],
  crypto: ['All', 'Macro', 'On-Chain', 'Sentiment'],
  forex: ['All', 'News'],
  commodities: ['All', 'News'],
  bonds: ['All', 'News'],
};

/** The Pro comparative series — ONLY from the existing /api/history data. */
export const COMPARATIVE: Record<StorybookAsset, { label: string; symbol: string; note: string }> = {
  stocks: { label: 'NIFTY 50', symbol: 'NIFTY50', note: 'stock vs NIFTY' },
  crypto: { label: 'ETH', symbol: 'ETH', note: 'BTC vs ETH (the asset vs ETH)' },
  forex: { label: 'GBP/USD', symbol: 'GBP/USD', note: 'pair vs GBP/USD' },
  commodities: { label: 'SILVER', symbol: 'SILVER', note: 'Gold vs Silver (the asset vs Silver)' },
  bonds: { label: 'IN 10Y', symbol: 'IN10YS', note: 'US vs IN 10Y — bonds carry no instrument history on /api/history, so this series renders the honest empty state' },
};

/** Extra live symbols each class reads from the SAME /api/prices/batch hook —
 *  OTHER instruments only (the metals legs, the INR crosses, the curve). The
 *  asset's OWN quote is never one of them for a class with a detail bundle
 *  (DETAIL_BUNDLE_ASSETS): the batch's regular-market print is a different
 *  price from the bundle's last daily close, and the Story shows the bundle's. */
export const LIVE_SYMBOLS: Record<StorybookAsset, readonly string[]> = {
  stocks: [],
  crypto: ['ETH'],
  forex: ['GBP/USD', 'USD/INR', 'EUR/INR', 'GBP/INR'],
  commodities: ['GOLD', 'SILVER', 'WTI', 'BRENT'],
  bonds: ['US2Y', 'US5Y', 'US10Y', 'US30Y', 'IN10YS'],
};

/** story-snapshot (v8.8.4): ONE canonical instrument snapshot per page. The
 *  classes listed here own a detail bundle, and the Story's quote and 52-week
 *  range come from THAT bundle — the same GET the page's workspace makes, never
 *  the prices batch or the 1Y series' min/max. `timeframe` is the workspace's
 *  own default interval, so the Story's request is the page's initial one (the
 *  quote and the range are read from the daily series and do not depend on it).
 *  A class absent here has no bundle and keeps the batch quote. */
export type DetailBundleSource =
  | { kind: 'stock'; timeframe: Timeframe }
  | { kind: 'commodity'; timeframe: CommodityTimeframe };
export const DETAIL_BUNDLE_ASSETS: Partial<Record<StorybookAsset, DetailBundleSource>> = {
  // StockDetailWorkspace reads no `?tf=`: it always starts at this default.
  stocks: { kind: 'stock', timeframe: '1Y' },
  commodities: { kind: 'commodity', timeframe: DEFAULT_COMMODITY_TIMEFRAME },
};

/** The interval the Story's ONE bundle request targets — exactly the interval the
 *  page's workspace requests first, so the two consumers ask for the SAME URL and
 *  share ONE request (lib/stockDetail/clientBundle, BundleRequestShare). The
 *  commodity workspace reads `?tf=` (validated; its default otherwise); the stock
 *  workspace reads no `?tf=`. The quote and the range do not depend on the
 *  interval. Null for a class without a bundle. */
export function detailBundleTimeframe(asset: StorybookAsset, tfParam: string | null): Timeframe | CommodityTimeframe | null {
  const source = DETAIL_BUNDLE_ASSETS[asset];
  if (!source) return null;
  // isCommodityTimeframe matches case-insensitively, so the upper-cased value is a valid interval.
  return source.kind === 'commodity' && isCommodityTimeframe(tfParam) ? (tfParam.toUpperCase() as CommodityTimeframe) : source.timeframe;
}

export interface DockPersona {
  id: string;
  name: string;
  initials: string;
  note: string;
  origin: 'class' | 'registry';
  /** The canonical chat-registry id the route resolves, or null (lens only). */
  chatId: string | null;
}

function chatIdFor(candidates: readonly (string | undefined)[]): string | null {
  for (const c of candidates) {
    if (!c) continue;
    const id = resolvePersonaId(c) ?? resolvePersonaId(c.split(' ').pop() ?? c);
    if (id) return id;
  }
  return null;
}

/** Every id the chat route resolves (PERSONA_DISPLAY is the client-safe projection the
 *  route's resolvePersonaId reads) — display fields from the same projection. */
const registryPersonas: DockPersona[] = PERSONA_DISPLAY.map((p) => ({
  id: p.id,
  name: p.fullName,
  initials: p.fullName.replace(/[^A-Za-z]/g, '').slice(0, 2).toUpperCase(),
  note: p.label || p.category || 'Rishi',
  origin: 'registry',
  chatId: resolvePersonaId(p.id),
}));

function classPersonas(list: ReadonlyArray<{ key: string; name: string; initials: string; note: string }>): DockPersona[] {
  return list.map((p) => {
    const chatId = chatIdFor([p.key, p.name]);
    return { id: chatId ?? p.key, name: p.name, initials: p.initials, note: p.note, origin: 'class', chatId };
  });
}
const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

/** The three bond lenses BondDetailClient already lists (names mirrored from
 *  that component; it exports no roster). */
const BOND_CLASS_LENSES = [
  { key: 'bill-gross', name: 'Bill Gross', initials: 'BG', note: 'Bond King' },
  { key: 'jeffrey-gundlach', name: 'Jeffrey Gundlach', initials: 'JG', note: 'DoubleLine' },
  { key: 'mohamed-el-erian', name: 'Mohamed El-Erian', initials: 'ME', note: 'Macro Strategist' },
];

const classList: Record<StorybookAsset, DockPersona[]> = {
  stocks: [],
  crypto: classPersonas(CRYPTO_GURUS.map((g) => ({ key: g.id, name: g.name, initials: g.initials, note: g.tag }))),
  forex: classPersonas(FOREX_MACRO_RISHIS.map((r) => ({ key: slug(r.name), name: r.name, initials: r.initials, note: r.lens }))),
  commodities: classPersonas(COMMODITY_GURUS.map((g) => ({ key: g.id, name: g.name, initials: g.initials, note: g.focus.split(',')[0] }))),
  bonds: classPersonas(BOND_CLASS_LENSES),
};

function withRegistry(asset: StorybookAsset, own: DockPersona[]): DockPersona[] {
  const seen = new Set(own.map((p) => p.chatId ?? p.id));
  const registry = registryPersonas.filter((p) => !seen.has(p.id));
  return [...own, ...registry];
}

export const DOCK_PERSONAS: Record<StorybookAsset, readonly DockPersona[]> = {
  stocks: registryPersonas,
  crypto: withRegistry('crypto', classList.crypto),
  forex: withRegistry('forex', classList.forex),
  commodities: withRegistry('commodities', classList.commodities),
  bonds: withRegistry('bonds', classList.bonds),
};

export function quickSelect(personas: readonly DockPersona[]): DockPersona[] {
  return personas.filter((p) => p.chatId !== null).slice(0, 4);
}
export function defaultPersonaId(personas: readonly DockPersona[]): string {
  return (personas.find((p) => p.chatId !== null) ?? personas[0])?.id ?? 'damani';
}
