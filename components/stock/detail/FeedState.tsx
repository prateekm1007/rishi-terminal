"use client";

import { useEffect, useState } from "react";
import { useParams } from "next/navigation";

import { ProvenanceBadge } from "@/components/v81/ProvenanceBadge";

import { feedEvidence } from "./evidenceState";
import { fetchFeedStatus, type FeedAnswer, type FeedKind } from "./feedStatus";

/**
 * v8.8 §08 — the State cell of the Evidence & Filings index for the two
 * fundamentals feeds (quarterly financials, shareholding). The index is a
 * server slot without the symbol prop, so the symbol is read from the route.
 * Until the feed answers the cell says it is checking; afterwards it shows
 * the registry badge for what the feed ACTUALLY returned (live → delayed /
 * observed; 503 or a non-live payload → unavailable) — never a typed word.
 */
export function FeedState({ type }: { type: FeedKind }) {
  const params = useParams<{ symbol: string }>();
  const symbol = String(params?.symbol ?? "").toUpperCase();
  const [answer, setAnswer] = useState<FeedAnswer | null>(() => (symbol ? null : { status: "unavailable", reason: "no symbol in the page address" }));

  useEffect(() => {
    if (!symbol) return;
    let mounted = true;
    const controller = new AbortController();
    fetchFeedStatus(symbol, type, controller.signal).then(
      (a) => { if (mounted) setAnswer(a); },
      () => { if (mounted) setAnswer({ status: "unavailable", reason: "the feed request failed" }); },
    );
    return () => { mounted = false; controller.abort(); };
  }, [symbol, type]);

  const face = feedEvidence(answer?.status ?? "unknown", answer?.reason);
  return (
    <span className="sd-feed-state" data-sd-feed={type} data-sd-feed-status={answer?.status ?? "unknown"} title={face.limitations || undefined}>
      {answer === null ? (
        <span className="ks">Checking the feed…</span>
      ) : (
        <>
          <ProvenanceBadge state={face.state} />
          <span className="ks"> {answer.status === "live" ? "live feed answered · delayed by publication" : "feed unavailable — nothing shown in its place"}</span>
        </>
      )}
    </span>
  );
}
