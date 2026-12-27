'use client';

import { useState, useEffect, useMemo } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
// P0-8 (rule 17): NEWS_FEED, TICKER_ITEMS, TRENDING_TOPICS, IPL_TEAMS and
// CRICKET_LIVE were imported here and never used — the list page renders
// only the live RSS items (allNews = liveNews). The fabricated static
// stories are NOT a fallback for this surface.
import { NewsItem } from '../../data/news';
import { fetchAllNews, formatAbsoluteNewsTime, LiveNewsItem } from '../../lib/newsApi';
import { useLanguage } from '../../lib/language';
import { useLivePrices } from '../../hooks/useLivePrices';

type Region   = 'ALL' | 'INDIA' | 'GLOBAL' | 'CRYPTO' | 'SPORTS';
type Category = 'All' | 'Markets' | 'Economy' | 'Earnings' | 'Cricket' | 'IPL' | 'Tech' | 'Regulation' | 'Corporate' | 'Crypto';

function timeAgoLabel(min: number) {
  if (min < 1)    return 'just now';
  if (min < 60)   return min + 'm ago';
  if (min < 1440) return Math.floor(min / 60) + 'h ago';
  return Math.floor(min / 1440) + 'd ago';
}

function impactColor(impact: string) {
  if (impact === 'POSITIVE') return '#10B981';
  if (impact === 'NEGATIVE') return '#EF4444';
  return '#818CF8';
}

function impactBg(impact: string) {
  if (impact === 'POSITIVE') return '#10B98115';
  if (impact === 'NEGATIVE') return '#EF444415';
  return '#818CF815';
}

function regionColor(r: string) {
  if (r === 'INDIA')  return '#F59E0B';
  if (r === 'GLOBAL') return '#818CF8';
  if (r === 'SPORTS') return '#10B981';
  return '#A78BFA';
}

function regionFlag(r: string) {
  if (r === 'INDIA')  return 'IN';
  if (r === 'GLOBAL') return 'GL';
  if (r === 'SPORTS') return 'SP';
  return 'CR';
}

function SkeletonCard() {
  return (
    <div className="card-sacred" style={{ padding: 16, borderLeft: '3px solid var(--border-primary)' }}>
      <div style={{ display: 'flex', gap: 6, marginBottom: 10 }}>
        <div style={{ height: 18, width: 48, borderRadius: 4, background: 'var(--bg-secondary)', animation: 'skp 1.4s ease-in-out infinite' }} />
        <div style={{ height: 18, width: 60, borderRadius: 4, background: 'var(--bg-secondary)', animation: 'skp 1.4s ease-in-out infinite 0.1s' }} />
        <div style={{ height: 18, width: 52, borderRadius: 4, background: 'var(--bg-secondary)', animation: 'skp 1.4s ease-in-out infinite 0.2s' }} />
      </div>
      <div style={{ height: 20, width: '85%', borderRadius: 4, background: 'var(--bg-secondary)', marginBottom: 8, animation: 'skp 1.4s ease-in-out infinite 0.1s' }} />
      <div style={{ height: 20, width: '65%', borderRadius: 4, background: 'var(--bg-secondary)', marginBottom: 10, animation: 'skp 1.4s ease-in-out infinite 0.15s' }} />
      <div style={{ height: 13, width: '90%', borderRadius: 4, background: 'var(--bg-secondary)', marginBottom: 6, animation: 'skp 1.4s ease-in-out infinite 0.2s' }} />
      <div style={{ height: 13, width: '70%', borderRadius: 4, background: 'var(--bg-secondary)', marginBottom: 10, animation: 'skp 1.4s ease-in-out infinite 0.25s' }} />
      <div style={{ display: 'flex', gap: 8, marginTop: 10 }}>
        <div style={{ height: 10, width: 60, borderRadius: 4, background: 'var(--bg-secondary)', animation: 'skp 1.4s ease-in-out infinite 0.3s' }} />
        <div style={{ height: 10, width: 10, borderRadius: 4, background: 'var(--bg-secondary)', animation: 'skp 1.4s ease-in-out infinite 0.35s' }} />
        <div style={{ height: 10, width: 40, borderRadius: 4, background: 'var(--bg-secondary)', animation: 'skp 1.4s ease-in-out infinite 0.4s' }} />
      </div>
    </div>
  );
}

function NewsCard({ news, saved, toggleSave, t }: {
  news: NewsItem | LiveNewsItem;
  saved: string[];
  toggleSave: (id: string) => void;
  t: (key: string) => string;
}) {
  const router  = useRouter();
  const isSaved = saved.includes(news.id);

  const handleClick = () => {
    if (news.url && news.url !== '#') {
      window.open(news.url, '_blank', 'noopener,noreferrer');
    } else {
      router.push('/news/' + news.id);
    }
  };

  // W4.1.4: sports carries no financial sentiment — enforced again at
  // render so a stale cached payload (pre-fix server impact) can never
  // show a BULLISH/BEARISH chip on a cricket injury report.
  const effectiveImpact = news.region === 'SPORTS' || news.category === 'Cricket' || news.category === 'IPL'
    ? 'NEUTRAL'
    : news.impact;
  const impactLabel = effectiveImpact === 'POSITIVE' ? t('news.bullish') : effectiveImpact === 'NEGATIVE' ? t('news.bearish') : t('news.neutral');

  // W4.1.1: the publisher URL as a REAL anchor (copy-link, middle-click,
  // no-JS all work) — the live audit found zero source links on the page
  // because the card only window.open()ed on mouse click.
  const externalUrl = news.url && /^https?:\/\//i.test(news.url) ? news.url : null;
  const absoluteTime = formatAbsoluteNewsTime('pubDate' in news ? news.pubDate : '');

  // Audit 2026-10-02 (F): the card is a semantic link (opens the article)
  // — role + tabIndex + Enter/Space activation, not a mouse-only div.
  const handleKey = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      handleClick();
    }
  };

  return (
    <div
      onClick={handleClick}
      onKeyDown={handleKey}
      role="link"
      tabIndex={0}
      aria-label={`${news.headline} — ${news.source}`}
      className="card-sacred"
      style={{ padding: 16, cursor: 'pointer', transition: 'all 0.15s', borderLeft: '3px solid ' + impactColor(effectiveImpact) }}
      onMouseEnter={e => (e.currentTarget as HTMLElement).style.transform = 'translateY(-2px)'}
      onMouseLeave={e => (e.currentTarget as HTMLElement).style.transform = 'translateY(0)'}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 10, gap: 8 }}>
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', flex: 1 }}>
          <span style={{ fontSize: 8, fontFamily: 'monospace', letterSpacing: 1, color: regionColor(news.region), background: regionColor(news.region) + '15', border: '1px solid ' + regionColor(news.region) + '30', borderRadius: 4, padding: '2px 7px', fontWeight: 700 }}>{regionFlag(news.region)} {news.region}</span>
          <span style={{ fontSize: 8, color: 'var(--text-muted)', background: 'var(--bg-secondary)', borderRadius: 4, padding: '2px 7px' }}>{news.category}</span>
          <span style={{ fontSize: 8, fontWeight: 700, color: impactColor(effectiveImpact), background: impactBg(effectiveImpact), borderRadius: 4, padding: '2px 7px', letterSpacing: 1 }}>{impactLabel}</span>
        </div>
        <button onClick={e => { e.stopPropagation(); toggleSave(news.id); }} style={{ background: 'none', border: 'none', cursor: 'pointer', fontSize: 18, color: isSaved ? 'var(--accent-gold)' : 'var(--text-muted)', transition: 'color 0.2s' }}>{isSaved ? '\u2605' : '\u2606'}</button>
      </div>
      <h3 style={{ fontSize: 16, fontWeight: 700, color: 'var(--text-primary)', marginBottom: 8, lineHeight: 1.4 }}>
        {externalUrl ? (
          <a
            href={externalUrl}
            target="_blank"
            rel="noopener noreferrer"
            onClick={e => e.stopPropagation()}
            style={{ color: 'inherit', textDecoration: 'none' }}
          >
            {news.headline}
          </a>
        ) : (
          news.headline
        )}
      </h3>
      {news.summary && news.summary !== news.headline && news.summary.length > 30 && (
        <p style={{ fontSize: 13, color: 'var(--text-secondary)', lineHeight: 1.5, marginBottom: 10 }}>{news.summary}</p>
      )}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 10 }}>
        <div style={{ display: 'flex', gap: 8, fontSize: 10, color: 'var(--text-muted)', fontFamily: 'monospace' }}>
          <span>{news.source}</span>
          <span>&bull;</span>
          {/* W4.1.2: absolute stamp beside the relative age. */}
          {absoluteTime !== null && <><span>{absoluteTime}</span><span>&bull;</span></>}
          <span>{timeAgoLabel(news.minutesAgo)}</span>
        </div>
        {/* ENG-6 (round 54): the ticker-chips block that lived here was
            DEAD CODE — the /api/news item shape carries no `tickers` field
            (verified against the route's response type), so the `any`-cast
            access was always undefined and the chips could never render.
            Deleted, not typed (rule 17). */}
      </div>
    </div>
  );
}

export default function NewsPage() {
  const { t } = useLanguage();
  const [region, setRegion]       = useState<Region>('ALL');
  const [category, setCategory]   = useState<Category>('All');
  const [saved, setSaved]         = useState<string[]>([]);
  const [liveNews, setLiveNews]   = useState<LiveNewsItem[]>([]);
  // Round 54 (founder order 2026-10-13): the first byte renders the
  // HONEST empty state, never a loading affordance — "No headlines yet."
  // is server-rendered (a no-JS viewer sees the honest state, not a
  // skeleton that never resolves). The skeleton appears only for
  // post-hydration fetches (the X3 pattern from LivePriceWidget), so the
  // SSR render and the hydration-matching first paint stay byte-identical
  // (Rule 18): both start from loading=false and the mount effect flips
  // it once an actual fetch is in flight.
  const [loading, setLoading]     = useState(false);
  const [hasFetched, setHasFetched] = useState(false);
  const [fetchFailed, setFetchFailed] = useState(false);

  const tickerSymbols = useMemo(() => ['BTC', 'ETH', 'GOLD', 'SILVER', 'WTI', 'RELIANCE', 'TCS', 'INFY'], []);
  const { prices } = useLivePrices(tickerSymbols);

  const tickerItems = useMemo(() => {
    return tickerSymbols.map(sym => {
      const livePrice = prices[sym];
      // G6: no observation keeps the ticker's '—' unavailable visual; an
      // entry with an unobserved price/change renders '—', never 0/0.00%.
      // W4.1.3: unobserved renders a single honest em dash (the '--'
      // placeholder next to the change dash read as a broken tape).
      if (!livePrice) return { symbol: sym, price: '\u2014', change: null };
      const p = livePrice.price;
      const priceFormatted = typeof p !== 'number'
        ? '—'
        : sym.startsWith('BTC') || sym.startsWith('ETH')
        ? '$' + p.toLocaleString('en-US', { maximumFractionDigits: 0 })
        : sym === 'GOLD' || sym === 'SILVER' || sym === 'WTI'
        ? '$' + p.toFixed(2)
        : '' + p.toFixed(2);
      // C36: the ticker % reads ONLY the percent channel (never `change`).
      return { symbol: sym, price: priceFormatted, change: typeof livePrice.changePercent24h === 'number' ? livePrice.changePercent24h : null };
    });
  }, [prices, tickerSymbols]);

  useEffect(() => {
    // ENG-6: the restore is deferred one tick off the effect body —
    // synchronous setState in the effect cascaded renders.
    const savedStr = localStorage.getItem('rishi_saved_news');
    if (!savedStr) return;
    const restore = setTimeout(() => {
      try { setSaved(JSON.parse(savedStr)); }
      catch { setSaved([]); }
    }, 0);
    return () => clearTimeout(restore);
  }, []);

  useEffect(() => {
    let cancelled = false;
    // ENG-6: deferred setState transitions registered here so both cleanup
    // paths clear them (a late cache display after unmount would leak).
    const pendingTimeouts: Array<() => void> = [];

    async function loadLive(silent: boolean = false) {
      if (!silent) setLoading(true);
      try {
        const news = await fetchAllNews();
        if (!cancelled) {
          setLiveNews(news);
          // Round-5 audit (finding 16): an explicit failure state. A silent
          // catch left the page blank with no explanation and no retry.
          setFetchFailed(false);
          try { localStorage.setItem('rishi.news.cache', JSON.stringify({ ts: Date.now(), news })); } catch {}
        }
      } catch {
        if (!cancelled) setFetchFailed(true);
      } finally {
        if (!cancelled) {
          setLoading(false);
          // Round 54: once a fetch has COMPLETED, the empty state may
          // claim what it verified — "the feed is empty". Before that
          // (the first byte), the honest subline discloses the loading
          // mechanism instead of asserting a feed state.
          setHasFetched(true);
        }
      }
    }

    // Try localStorage cache first — show instantly
    try {
      const cached = localStorage.getItem('rishi.news.cache');
      if (cached) {
        const parsed = JSON.parse(cached);
        const age = Date.now() - (parsed.ts || 0);
        if (parsed.news && Array.isArray(parsed.news) && parsed.news.length > 0) {
          // ENG-6: the cache display is deferred one tick off the effect
          // body — synchronous setState in the effect cascaded renders.
          const show = setTimeout(() => {
            if (cancelled) return;
            setLiveNews(parsed.news);
            setLoading(false);
          }, 0);
          const showClear = () => clearTimeout(show);
          pendingTimeouts.push(showClear);
          // Stale? Refresh silently in background
          if (age >= 120000) { loadLive(true); }
          const interval = setInterval(() => loadLive(true), 300000);
          return () => { cancelled = true; clearInterval(interval); pendingTimeouts.forEach(clear => clear()); };
        }
      }
    } catch {}

    // No cache — show skeleton, fetch fresh
    loadLive(false);
    const interval = setInterval(() => loadLive(true), 300000);
    return () => { cancelled = true; clearInterval(interval); pendingTimeouts.forEach(clear => clear()); };
  }, []);

  const toggleSave = (id: string) => {
    const updated = saved.includes(id) ? saved.filter(s => s !== id) : [...saved, id];
    setSaved(updated);
    localStorage.setItem('rishi_saved_news', JSON.stringify(updated));
  };

  const allNews = liveNews;
  // Full-tab audit 2026-12-27: "ALL" is the markets view — SPORTS items
  // (cricket/IPL) are behind their own tab, never mixed into the default
  // market-intelligence list. The server default aggregate excludes
  // sports the same way (lib/news/server selectRssFeeds).
  const inScope = (n: LiveNewsItem) =>
    region === 'ALL' ? n.region !== 'SPORTS' : n.region === region;
  const filtered = allNews
    .filter(inScope)
    .filter(n => category === 'All' || n.category === category);

  const categories: Category[] = ['All', 'Markets', 'Economy', 'Earnings', 'Cricket', 'IPL', 'Tech', 'Regulation', 'Corporate', 'Crypto'];

  const categoryCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const n of allNews) {
      if (region === 'ALL' ? n.region === 'SPORTS' : n.region !== region) continue;
      counts[n.category] = (counts[n.category] || 0) + 1;
    }
    return counts;
  }, [allNews, region]);

  return (
    <main className="page-bg">
      <style jsx>{`
        @keyframes scroll-ticker { 0% { transform: translateX(0); } 100% { transform: translateX(-50%); } }
        @keyframes skp { 0%, 100% { opacity: 1; } 50% { opacity: 0.35; } }
      `}</style>

      {/* Live Ticker */}
      <div style={{ background: 'var(--bg-secondary)', borderBottom: '1px solid var(--border-primary)', padding: '10px 0', overflow: 'hidden' }}>
        <div style={{ display: 'flex', gap: 32, animation: 'scroll-ticker 30s linear infinite', whiteSpace: 'nowrap' }}>
          {[...tickerItems, ...tickerItems].map((item, idx) => (
            <div key={idx} style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <span style={{ fontSize: 11, fontFamily: 'monospace', fontWeight: 700, color: 'var(--accent-gold)' }}>{item.symbol}</span>
              <span style={{ fontSize: 11, fontFamily: 'monospace', color: 'var(--text-primary)' }}>{item.price}</span>
              <span style={{ fontSize: 10, fontFamily: 'monospace', fontWeight: 700, color: item.change === null ? 'var(--text-muted)' : item.change >= 0 ? 'var(--accent-green)' : 'var(--accent-red)' }}>{item.change === null ? '—' : `${item.change >= 0 ? '+' : ''}${item.change.toFixed(2)}%`}</span>
            </div>
          ))}
        </div>
      </div>

      <div className="page-header">
        <div className="content-wrapper">
          <div className="page-breadcrumb">
            <Link href="/" style={{ color: 'var(--accent-gold)', textDecoration: 'none' }}>RISHI TERMINAL</Link>
            {' > '}
            <span>{t('news.breadcrumb')}</span>
          </div>
          <h1 className="page-title" style={{ color: 'var(--accent-gold)', marginBottom: 8 }}>{t('news.title')}</h1>
          <p className="page-subtitle" style={{ maxWidth: 600 }}>{t('news.subtitle')}</p>
        </div>
      </div>

      <div className="content-wrapper" style={{ padding: '28px 24px' }}>
        {/* Region filter (round 54, founder order 2026-10-13: "Remove
            'region and category filters' from the meta description, or
            build the filters" — BUILT): the region state and the
            region-aware filtering already existed with no UI to reach
            them; these pills complete the promised filter. Counts are
            whole-feed per region (the category row below is
            region-aware, matching the list). */}
        <div style={{ display: 'flex', gap: 8, marginBottom: 12, flexWrap: 'nowrap', overflowX: 'auto', paddingBottom: 8, WebkitOverflowScrolling: 'touch' }}>
          {(['ALL', 'INDIA', 'GLOBAL', 'CRYPTO', 'SPORTS'] as Region[]).map(r => {
            const count = r === 'ALL' ? allNews.filter(n => n.region !== 'SPORTS').length : allNews.filter(n => n.region === r).length;
            if (r !== 'ALL' && count === 0) return null;
            return (
              <button key={r} onClick={() => setRegion(r)} aria-pressed={region === r} style={{ padding: '8px 16px', borderRadius: 8, fontSize: 12, cursor: 'pointer', fontWeight: region === r ? 700 : 500, border: region === r ? '1px solid rgba(245,158,11,0.5)' : '1px solid rgba(30,41,59,0.8)', background: region === r ? 'rgba(245,158,11,0.15)' : 'rgba(17,24,39,0.85)', color: region === r ? '#F59E0B' : 'var(--text-muted)', fontFamily: 'monospace', whiteSpace: 'nowrap', flexShrink: 0 }}>
                {r === 'ALL' ? 'ALL MARKETS' : r} {count > 0 && <span style={{ opacity: 0.6 }}>({count})</span>}
              </button>
            );
          })}
        </div>

        {/* Filters */}
        <div style={{ display: 'flex', gap: 8, marginBottom: 24, flexWrap: 'nowrap', overflowX: 'auto', paddingBottom: 8, WebkitOverflowScrolling: 'touch' }}>
          {categories.map(c => {
            // Audit 2026-10-02 (P2): counts are REGION-AWARE — the pills
            // previously showed whole-dataset counts while the list below
            // was region-filtered (categoryCounts was computed but unused).
            const count = c === 'All'
              ? allNews.filter(inScope).length
              : (categoryCounts[c] ?? 0);
            if (c !== 'All' && count === 0) return null;
            return (
              <button key={c} onClick={() => setCategory(c)} style={{ padding: '8px 16px', borderRadius: 8, fontSize: 12, cursor: 'pointer', fontWeight: category === c ? 700 : 500, border: category === c ? '1px solid rgba(212,175,55,0.5)' : '1px solid rgba(30,41,59,0.8)', background: category === c ? 'rgba(212,175,55,0.15)' : 'rgba(17,24,39,0.85)', color: category === c ? 'var(--accent-gold)' : 'var(--text-muted)', fontFamily: 'monospace', whiteSpace: 'nowrap', flexShrink: 0 }}>
                {c} {count > 0 && <span style={{ opacity: 0.6 }}>({count})</span>}
              </button>
            );
          })}
        </div>

        {/* Skeleton while loading with no cache — post-hydration only
            (round 54): the first byte renders the honest empty state
            below; the skeleton appears once a real fetch is in flight. */}
        {loading && liveNews.length === 0 && (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(350px, 1fr))', gap: 16 }}>
            {Array.from({ length: 12 }).map((_, i) => <SkeletonCard key={i} />)}
          </div>
        )}

        {/* Round-5 audit (finding 16): explicit fetch-failure state — a blank
            page with no explanation is indistinguishable from "no news".
            Round 53 (founder item 5, DELIV-4): the "Live" word overclaimed —
            the page aggregates RSS feeds (revalidated, delayed), so the
            failure state names the FEED, matching the honest empty state's
            vocabulary ("No headlines yet"). */}
        {!loading && liveNews.length === 0 && fetchFailed && (
          <div style={{ textAlign: 'center', padding: '60px 20px', color: 'var(--text-muted)' }}>
            <div style={{ fontSize: 28, marginBottom: 12 }}>📡</div>
            <div style={{ fontSize: 14, marginBottom: 6 }}>The news feed is unavailable right now.</div>
            <div style={{ fontSize: 12, marginBottom: 16 }}>Nothing is shown rather than made-up headlines.</div>
            <button
              onClick={() => { setFetchFailed(false); window.location.reload(); }}
              style={{ padding: '8px 20px', borderRadius: 8, border: '1px solid var(--border-primary)', background: 'var(--bg-secondary)', color: 'var(--text-primary)', fontSize: 12, cursor: 'pointer' }}
            >
              Retry
            </button>
          </div>
        )}

        {!loading && liveNews.length === 0 && !fetchFailed && (
          <div style={{ textAlign: 'center', padding: '60px 20px', color: 'var(--text-muted)' }}>
            {/* RESP-2 (founder order 2026-10-12): the founder named the
                empty state's exact words — "No headlines yet". Round 54:
                this state is the SERVER-rendered first byte (no-JS
                viewers see it verbatim); the subline is state-honest —
                before a fetch completes it discloses the loading
                mechanism (never claiming a feed state it has not
                checked); after a fetch returns zero items it states the
                verified emptiness. */}
            <div style={{ fontSize: 14, marginBottom: 8 }}>No headlines yet.</div>
            <div style={{ fontSize: 12 }}>
              {hasFetched
                ? 'The feed is empty right now — nothing is shown rather than made-up headlines.'
                : 'Headlines load in the browser — nothing is shown rather than made-up headlines.'}
            </div>
          </div>
        )}

        {/* News Grid */}
        {liveNews.length > 0 && (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(350px, 1fr))', gap: 16 }}>
            {filtered.map(news => <NewsCard key={news.id} news={news} saved={saved} toggleSave={toggleSave} t={t} />)}
          </div>
        )}

        {!loading && filtered.length === 0 && liveNews.length > 0 && (
          <div style={{ textAlign: 'center', padding: '60px 20px', color: 'var(--text-muted)', fontSize: 14 }}>No news found for selected filters.</div>
        )}
      </div>
    </main>
  );
}
