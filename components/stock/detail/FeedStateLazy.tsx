"use client";

import dynamic from "next/dynamic";

/**
 * The two feed-state cells of the Evidence & Filings index load their small
 * client component after hydration: the index itself is server-rendered and
 * the placeholder reserves the same line, so nothing shifts. This keeps the
 * feed fetch and its vocabulary out of the page's first-load JS.
 */
export const FeedStateLazy = dynamic(() => import("./FeedState").then((m) => m.FeedState), {
  ssr: false,
  loading: () => <span className="sd-feed-state ks" data-sd-feed-status="unknown">Checking the feed…</span>,
});
