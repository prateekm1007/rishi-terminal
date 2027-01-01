import Link from 'next/link';
import type { HomeNewsBentoData, HomeNewsHeadline } from '@/lib/news/homeBento';
import type { TapeCheck } from '@/lib/today/story';

export function ageLabel(minutesAgo: number): string {
  if (minutesAgo < 1) return "just now";
  if (minutesAgo < 60) return `${minutesAgo}m ago`;
  if (minutesAgo < 1440) return `${Math.floor(minutesAgo / 60)}h ago`;
  return `${Math.floor(minutesAgo / 1440)}d ago`;
}

function isHttpUrl(url: string): boolean {
  return /^https?:\/\//i.test(url);
}

/** The v7 "tape check": only when the headline names an instrument the page
 *  tracks. An observed quote prints its own MOVE and clock — never its level
 *  (the page renders one level per instrument, in its own table); an
 *  instrument without a quote on this render says so — never a borrowed
 *  number. Nothing renders when no instrument matches. */
function TapeMetric({ check }: { check: TapeCheck | null }) {
  if (!check) return null;
  if (!check.observed || check.changeText === null) {
    return (
      <span className="news-metric" data-news-tape={check.observed ? "no-change" : "unobserved"}>
        <b>—</b>
        <small>{check.instrument} · {check.observed ? "move not disclosed" : "not observed"}</small>
      </span>
    );
  }
  const up = check.changeText.includes("▲");
  return (
    <span className="news-metric" data-news-tape="observed">
      <b>{check.changeText}</b>
      <small className={up ? "up" : "down"}>
        {check.instrument}
        {check.at ? ` · ${check.at}` : ""}
      </small>
    </span>
  );
}

function NewsColumn({
  title,
  tone,
  items,
  tapeCheck,
}: {
  title: string;
  tone: "market" | "finance" | "sports";
  items: HomeNewsHeadline[];
  tapeCheck?: ((headline: string) => TapeCheck | null) | null;
}) {
  return (
    <section className={`home-news-col home-news-col--${tone}`} data-home-news-col={tone}>
      <div className="home-news-col-bar" aria-hidden="true" />
      <div className="home-news-col-head">
        <span className={`home-news-pill home-news-pill--${tone}`}>{title}</span>
      </div>
      {items.length === 0 ? (
        <p className="home-news-empty" data-home-news-empty={tone}>
          — UNAVAILABLE
        </p>
      ) : (
        <ul className="home-news-list">
          {items.map((item) => {
            const check = tapeCheck ? tapeCheck(item.headline) : null;
            const body = (
              <>
                <span className="news-copy">
                  <span className="home-news-headline">{item.headline}</span>
                  <span className="home-news-meta">
                    <span className="home-news-source">{item.source}</span>
                    <span aria-hidden="true"> · </span>
                    <span>{ageLabel(item.minutesAgo)}</span>
                  </span>
                </span>
                <TapeMetric check={check} />
              </>
            );
            return (
              <li key={`${tone}-${item.headline}`} className="home-news-card" data-topic={tone}>
                {isHttpUrl(item.url) ? (
                  <a href={item.url} target="_blank" rel="noopener noreferrer" className="home-news-link">
                    {body}
                  </a>
                ) : (
                  <div className="home-news-link">{body}</div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

export function HomeNewsBento({
  news,
  tapeCheck = null,
}: {
  news: HomeNewsBentoData;
  /** today-v7: the page's tape-check resolver (pure over this render's
   *  quotes). Omitted → no tape checks render. */
  tapeCheck?: ((headline: string) => TapeCheck | null) | null;
}) {
  return (
    <section className="home-news-bento" data-home-news-bento aria-label="News">
      <div className="home-news-bento-head">
        <Link href="/news" className="home-news-view-all">
          View All News →
        </Link>
      </div>
      <div className="home-news-grid">
        <NewsColumn title="Market News" tone="market" items={news.market} tapeCheck={tapeCheck} />
        <NewsColumn title="Finance News" tone="finance" items={news.finance} tapeCheck={tapeCheck} />
        <NewsColumn title="Sports News" tone="sports" items={news.sports} tapeCheck={tapeCheck} />
      </div>
    </section>
  );
}
