"use client";

// components/today/TodayCommandBar.tsx — today-v8-integrated-today.
//
// The v8 "Today command / utility bar": the canonical instrument search
// (the SAME /api/search the shell's combobox calls — never a Today-only
// index) with the four quick actions the directive lists. The search is a
// real combobox: debounced requests, an abort per keystroke, explicit
// loading / empty / error states, ArrowUp / ArrowDown / Enter / Escape /
// Tab keys, options that are real options and a selected result that
// opens the instrument's canonical route.

import { useCallback, useEffect, useId, useRef, useState } from "react";
import Link from "next/link";

export interface CommandSearchResult {
  symbol: string;
  name: string;
  category: string;
  url: string;
  sector?: string;
}

type SearchStatus = "idle" | "loading" | "ready" | "empty" | "error";

const CATEGORY_LABELS: Record<string, string> = {
  stock: "NSE",
  index: "INDEX",
  crypto: "CRYPTO",
  commodity: "MCX",
  forex: "FX",
  bond: "BOND",
};

const DEBOUNCE_MS = 120;
const MIN_QUERY = 1;

export function TodayCommandBar({ screenedCount }: { screenedCount: number }) {
  const listboxId = useId();
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<CommandSearchResult[]>([]);
  const [status, setStatus] = useState<SearchStatus>("idle");
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const wrapRef = useRef<HTMLDivElement>(null);

  const close = useCallback(() => {
    setOpen(false);
    setActive(-1);
  }, []);

  // Selecting a result opens the instrument's canonical route (a plain
  // navigation — the page has no client router dependency to satisfy in
  // static renders, and the symbol identity travels in the URL).
  const go = useCallback(
    (r: CommandSearchResult) => {
      close();
      setQuery("");
      setResults([]);
      setStatus("idle");
      if (typeof window !== "undefined") window.location.assign(r.url);
    },
    [close],
  );

  // Debounced, abortable search against the canonical route.
  useEffect(() => {
    if (debounceRef.current) clearTimeout(debounceRef.current);
    if (abortRef.current) abortRef.current.abort();
    const q = query.trim();
    if (q.length < MIN_QUERY) {
      // deferred one tick off the effect body (no synchronous setState cascade)
      const reset = setTimeout(() => {
        setResults([]);
        setStatus("idle");
      }, 0);
      return () => clearTimeout(reset);
    }
    debounceRef.current = setTimeout(async () => {
      // the loading state is set inside the timer, never synchronously in
      // the effect body (react-hooks/set-state-in-effect)
      setStatus("loading");
      const controller = new AbortController();
      abortRef.current = controller;
      try {
        const res = await fetch(`/api/search?q=${encodeURIComponent(q)}&limit=8`, {
          signal: controller.signal,
          headers: { Accept: "application/json" },
        });
        if (!res.ok) throw new Error(`search ${res.status}`);
        const data = await res.json();
        const rows = Array.isArray(data?.results) ? data.results : [];
        setResults(rows);
        setActive(-1);
        setStatus(rows.length > 0 ? "ready" : "empty");
        setOpen(true);
      } catch {
        if (controller.signal.aborted) return;
        setStatus("error");
        setOpen(true);
      }
    }, DEBOUNCE_MS);
    return () => {
      if (debounceRef.current) clearTimeout(debounceRef.current);
    };
  }, [query]);

  // Close on an outside press.
  useEffect(() => {
    function onDown(e: MouseEvent) {
      if (wrapRef.current?.contains(e.target as Node)) return;
      close();
    }
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [close]);

  function onKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      if (results.length > 0) {
        setOpen(true);
        setActive((i) => Math.min(i + 1, results.length - 1));
      }
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActive((i) => Math.max(i - 1, -1));
    } else if (e.key === "Enter") {
      if (results.length === 0) return;
      e.preventDefault();
      void go(results[active >= 0 ? active : 0]);
    } else if (e.key === "Escape") {
      e.preventDefault();
      close();
    } else if (e.key === "Tab") {
      close();
    }
  }

  const expanded = open && (status === "ready" || status === "empty" || status === "error" || status === "loading");
  const statusText =
    status === "loading" ? "Searching…" :
    status === "empty" ? `No matching instrument for "${query.trim()}". Try a symbol (RELIANCE), an index (NIFTY, SENSEX) or an asset (GOLD, BTC).` :
    status === "error" ? "Instrument search is unavailable right now. Try again, or open Stocks below." :
    "";

  return (
    <section className="rt-command-bar" aria-label="Terminal search and shortcuts" data-today-command-bar>
      <div className="rt-search" ref={wrapRef}>
        <label htmlFor="today-instrument-search" className="eyebrow">
          Find an instrument
        </label>
        <div className="rt-search-field">
          <input
            id="today-instrument-search"
            type="search"
            role="combobox"
            autoComplete="off"
            aria-expanded={expanded}
            aria-controls={listboxId}
            aria-autocomplete="list"
            aria-activedescendant={active >= 0 && results[active] ? `${listboxId}-${active}` : undefined}
            aria-label="Search instruments on Today"
            placeholder="Search stocks, indices, crypto, commodities, FX…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onFocus={() => { if (results.length > 0) setOpen(true); }}
            onKeyDown={onKeyDown}
          />
          <kbd>⌘ K</kbd>
        </div>
        <div id={listboxId} role="listbox" aria-label="Instrument search results" className="rt-search-results" hidden={!expanded}>
          {status === "loading" ? (
            <div className="rt-search-option rt-search-status" role="status">Searching…</div>
          ) : null}
          {status === "ready"
            ? results.map((r, i) => (
                <a
                  key={`${r.category}:${r.symbol}`}
                  id={`${listboxId}-${i}`}
                  role="option"
                  aria-selected={i === active}
                  className={`rt-search-option${i === active ? " active" : ""}`}
                  href={r.url}
                  onClick={() => {
                    close();
                    setQuery("");
                    setResults([]);
                    setStatus("idle");
                  }}
                >
                  <span>
                    <b>{r.symbol}</b>
                    <small>
                      {r.name} · {CATEGORY_LABELS[r.category] ?? r.category}
                      {r.sector ? ` · ${r.sector}` : ""}
                    </small>
                  </span>
                </a>
              ))
            : null}
          {status === "empty" || status === "error" ? (
            <div className="rt-search-option rt-search-status" role="status">
              {statusText}
            </div>
          ) : null}
        </div>
      </div>
      <div className="rt-shortcuts" aria-label="Terminal shortcuts">
        <Link href="/lab?tab=compare"><span>Compare</span><b>Stocks</b></Link>
        <Link href="/stocks"><span>Screen</span><b>{screenedCount > 0 ? `${screenedCount.toLocaleString("en-IN")} stocks` : "Stocks"}</b></Link>
        <Link href="/alerts"><span>Watch</span><b>Alerts</b></Link>
        <Link href="/auth/signin"><span>Account</span><b>Sign in ↗</b></Link>
      </div>
      <p className="rt-command-status mute">
        Search covers the stock, index, crypto, commodity, forex and bond registries; quotes keep their own timestamps.
      </p>
    </section>
  );
}
