import Link from "next/link";
import type { HomeNewsBentoData, HomeNewsHeadline } from "@/lib/news/homeBento";

export function ageLabel(minutesAgo: number): string {
  if (minutesAgo < 1) return "just now";
  if (minutesAgo < 60) return `${minutesAgo}m ago`;
  if (minutesAgo < 1440) return `${Math.floor(minutesAgo / 60)}h ago`;
  return `${Math.floor(minutesAgo / 1440)}d ago`;
}

function isHttpUrl(url: string): boolean {
  return /^https?:\/\//i.test(url);
}

function NewsColumn({
  title,
  tone,
  items,
}: {
  title: string;
  tone: "market" | "finance" | "sports";
  items: HomeNewsHeadline[];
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
            const body = (
              <>
                <span className="home-news-headline">{item.headline}</span>
                <span className="home-news-meta">
                  <span className="home-news-source">{item.source}</span>
                  <span aria-hidden="true"> · </span>
                  <span>{ageLabel(item.minutesAgo)}</span>
                </span>
              </>
            );
            return (
              <li key={`${tone}-${item.headline}`} className="home-news-card">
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

export function HomeNewsBento({ news }: { news: HomeNewsBentoData }) {
  return (
    <section className="home-news-bento" data-home-news-bento aria-label="News">
      <div className="home-news-bento-head">
        <h2 className="home-news-bento-title">News</h2>
        <Link href="/news" className="home-news-view-all">
          View All News →
        </Link>
      </div>
      <div className="home-news-grid">
        <NewsColumn title="Market News" tone="market" items={news.market} />
        <NewsColumn title="Finance News" tone="finance" items={news.finance} />
        <NewsColumn title="Sports News" tone="sports" items={news.sports} />
      </div>
    </section>
  );
}
