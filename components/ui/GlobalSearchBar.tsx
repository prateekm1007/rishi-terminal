"use client";

import { useEffect, useRef, useState, useCallback } from "react";
import { useRouter } from "next/navigation";
import { useActivationEvents } from "@/hooks/useActivationEvents"; // DEMO-5: consent-gated activation events
import { slashShortcutIgnored } from "@/lib/keyboard/slashShortcut";

type Category = "stock" | "crypto" | "commodity" | "forex" | "bond" | "index";

interface SearchResult {
  symbol: string;
  name: string;
  category: Category;
  url: string;
  sector?: string;
}

const CATEGORY_COLORS: Record<string, string> = {
  stock: "var(--accent)",
  crypto: "var(--warn-fg)",
  commodity: "var(--accent)",
  forex: "var(--info-cyan)",
  bond: "var(--info-cyan)",
  index: "var(--accent)",
};

const CATEGORY_LABELS: Record<string, string> = {
  stock: "NSE",
  crypto: "CRYPTO",
  commodity: "MCX",
  forex: "FX",
  bond: "BOND",
  // Today v8 §5: indices are searchable (NIFTY 50, SENSEX, world indices)
  // and route to the Market Pulse desk that renders them.
  index: "INDEX",
};

export function GlobalSearchBar() {
  const router = useRouter();
  const { track } = useActivationEvents(); // DEMO-5: fail-closed consent gate
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<SearchResult[]>([]);
  // W4.4: true once the fetch for the CURRENT query has settled — the
  // "No results found" row renders only then, never mid-debounce.
  const [settled, setSettled] = useState(false);
  const [focused, setFocused] = useState(false);
  const [selected, setSelected] = useState(-1);
  const inputRef = useRef<HTMLInputElement>(null);
  const dropdownRef = useRef<HTMLDivElement>(null);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const navigate = useCallback((r: SearchResult) => {
    // DEMO-5 (G7-01): the search activation event — consent-gated in the
    // hook; the query TEXT never leaves this component (length only, no
    // PII in events).
    track("search_performed", { query_length: query.length, result_symbol: r.url.split("/").pop() ?? "" });
    router.push(r.url);
    setQuery("");
    setResults([]);
    setFocused(false);
    setSelected(-1);
    inputRef.current?.blur();
  }, [router, track, query]);

  // Fetch results (debounced)
  useEffect(() => {
    if (debounceRef.current) clearTimeout(debounceRef.current);
    if (abortRef.current) abortRef.current.abort();

    if (!query.trim()) {
      // ENG-6: the empty-query reset is deferred one tick off the effect
      // body — synchronous setState in the effect cascaded renders; the
      // reset itself is unchanged (clears stale results immediately after
      // the input empties).
      const reset = setTimeout(() => {
        setResults([]);
        setSelected(-1);
        setSettled(false);
      }, 0);
      return () => clearTimeout(reset);
    }

    debounceRef.current = setTimeout(async () => {
      const q = query.trim();
      abortRef.current = new AbortController();
      setSettled(false);

      try {
        const res = await fetch(`/api/search?q=${encodeURIComponent(q)}&limit=8`, {
          signal: abortRef.current.signal,
          headers: { "Accept": "application/json" },
        });
        if (!res.ok) return;

        const data = await res.json();
        setResults(Array.isArray(data?.results) ? data.results : []);
        setSelected(-1);
        setSettled(true);
      } catch {
        // ignore aborts
      }
    }, 120);

    return () => {
      if (debounceRef.current) clearTimeout(debounceRef.current);
    };
  }, [query]);

  // Click outside closes dropdown
  useEffect(() => {
    function onDown(e: MouseEvent) {
      const t = e.target as Node;
      if (dropdownRef.current && dropdownRef.current.contains(t)) return;
      if (inputRef.current && inputRef.current.contains(t)) return;
      setResults([]);
      setFocused(false);
      setSelected(-1);
    }
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, []);

  // Keyboard shortcut "/" focuses — unless the keystroke belongs to a
  // text-entry context. Issue #619 item 2 ("Chat cannot take '/'"): the
  // old guard excluded only HTMLInputElement, so typing "P/E" in the chat
  // (a TEXTAREA) jumped focus to search mid-sentence. INPUT, TEXTAREA,
  // SELECT and contentEditable hosts now own their keystrokes; the guard
  // is pure and unit-tested (lib/keyboard/slashShortcut).
  useEffect(() => {
    function onSlash(e: KeyboardEvent) {
      if (e.key !== "/") return;
      if (slashShortcutIgnored(document.activeElement)) return;
      e.preventDefault();
      inputRef.current?.focus();
    }
    document.addEventListener("keydown", onSlash);
    return () => document.removeEventListener("keydown", onSlash);
  }, []);

  const handleKey = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setSelected(s => Math.min(s + 1, results.length - 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setSelected(s => Math.max(s - 1, -1));
    } else if (e.key === "Enter") {
      e.preventDefault();
      if (selected >= 0 && results[selected]) return navigate(results[selected]);
      if (results[0]) return navigate(results[0]);
    } else if (e.key === "Escape") {
      setQuery("");
      setResults([]);
      setFocused(false);
      setSelected(-1);
      inputRef.current?.blur();
    } else if (e.key === "Tab") {
      // Today v8 §5 keyboard contract: Tab leaves the combobox (default
      // focus move is preserved) and the dropdown closes cleanly instead
      // of lingering over the page.
      setResults([]);
      setFocused(false);
      setSelected(-1);
    }
  };

  const showDropdown = focused && results.length > 0;
  // W4.4: a settled zero-match query (e.g. INVALIDXYZ) must SAY so —
  // pre-fix the dropdown simply never appeared and the search looked dead.
  const showEmpty = focused && settled && query.trim().length > 0 && results.length === 0;
  // Audit 2026-10-02 (F): combobox/listbox semantics — the input announces
  // itself, its expansion, and the active option; options are real options.
  const listboxId = "global-search-listbox";
  const activeDescendantId =
    selected >= 0 && results[selected] ? `${listboxId}-option-${selected}` : undefined;

  return (
    <div style={{ position: "relative", width: "100%", maxWidth: 560 }}>
      <div style={{
        display: "flex",
        alignItems: "center",
        background: "var(--bg-surface)",
        border: `1px solid ${focused ? "var(--accent)" : "var(--border-subtle)"}`,
        borderRadius: 12,
        padding: "0 14px",
        gap: 10,
        transition: "border-color 0.2s",
        boxShadow: focused ? "0 0 0 2px rgba(212,175,55,0.08)" : "none",
      }}>
        <svg width="15" height="15" viewBox="0 0 24 24" fill="none"
          stroke={focused ? "var(--accent)" : "var(--text-muted)"} strokeWidth="2"
          style={{ flexShrink: 0, transition: "stroke 0.2s" }}>
          <circle cx="11" cy="11" r="8"/>
          <line x1="21" y1="21" x2="16.65" y2="16.65"/>
        </svg>

        <input
          ref={inputRef}
          value={query}
          onChange={e => setQuery(e.target.value)}
          onFocus={() => setFocused(true)}
          onKeyDown={handleKey}
          placeholder="Search stocks, crypto, commodities, forex..."
          role="combobox"
          aria-expanded={showDropdown || showEmpty}
          aria-controls={listboxId}
          aria-autocomplete="list"
          aria-activedescendant={activeDescendantId}
          aria-label="Search instruments"
          style={{
            flex: 1,
            background: "transparent",
            border: "none",
            outline: "none",
            color: "var(--text-primary)",
            fontSize: 13,
            fontFamily: "monospace",
            padding: "10px 0",
            letterSpacing: 0.3,
          }}
          autoComplete="off"
          spellCheck={false}
        />

        {!focused && (
          <span style={{
            fontSize: 10,
            color: "var(--text-secondary)",
            fontFamily: "monospace",
            background: "var(--bg-elevated)",
            padding: "2px 6px",
            borderRadius: 6,
            border: "1px solid rgba(255,255,255,0.06)",
            flexShrink: 0,
          }}>
            /
          </span>
        )}

        {query && (
          <button
            onClick={() => { setQuery(""); setResults([]); inputRef.current?.focus(); }}
            style={{
              background: "none",
              border: "none",
              color: "var(--text-secondary)",
              cursor: "pointer",
              padding: 0,
              fontSize: 16,
              lineHeight: 1,
              flexShrink: 0,
            }}
            aria-label="Clear search"
          >
            x
          </button>
        )}
      </div>

      {(showDropdown || showEmpty) && (
        <div
          ref={dropdownRef}
          role="listbox"
          id={listboxId}
          aria-label="Search results"
          style={{
            position: "absolute",
            top: "calc(100% + 6px)",
            left: 0,
            right: 0,
            background: "var(--bg-surface)",
            border: "1px solid rgba(212,175,55,0.18)",
            borderRadius: 12,
            overflow: "hidden",
            zIndex: 9999,
            boxShadow: "0 16px 48px rgba(0,0,0,0.85)",
          }}
        >
          {showEmpty && (
            <div
              role="option"
              aria-selected={false}
              aria-disabled="true"
              style={{
                padding: "12px 16px",
                fontSize: 12,
                color: "var(--text-secondary)",
                fontFamily: "monospace",
              }}
            >
              No results found for &ldquo;{query.trim()}&rdquo;
            </div>
          )}

          {results.map((r, i) => (
            <div
              key={r.category + ":" + r.symbol}
              role="option"
              id={`${listboxId}-option-${i}`}
              aria-selected={i === selected}
              onMouseDown={() => navigate(r)}
              onMouseEnter={() => setSelected(i)}
              style={{
                display: "flex",
                alignItems: "center",
                gap: 12,
                padding: "10px 16px",
                cursor: "pointer",
                background: i === selected ? "rgba(212,175,55,0.08)" : "transparent",
                borderBottom: i < results.length - 1 ? "1px solid rgba(255,255,255,0.04)" : "none",
              }}
            >
              <span style={{
                fontSize: 9,
                fontFamily: "monospace",
                fontWeight: 700,
                color: CATEGORY_COLORS[r.category],
                background: CATEGORY_COLORS[r.category] + "18",
                padding: "2px 6px",
                borderRadius: 6,
                border: `1px solid ${CATEGORY_COLORS[r.category]}30`,
                minWidth: 44,
                textAlign: "center",
                flexShrink: 0,
              }}>
                {CATEGORY_LABELS[r.category]}
              </span>

              <span style={{
                fontSize: 13,
                fontWeight: 700,
                fontFamily: "monospace",
                color: "var(--text-primary)",
                minWidth: 80,
                flexShrink: 0,
              }}>
                {r.symbol}
              </span>

              <span style={{
                fontSize: 12,
                color: "var(--text-secondary)",
                overflow: "hidden",
                textOverflow: "ellipsis",
                whiteSpace: "nowrap",
              }}>
                {r.name}
              </span>

              {r.sector && (
                <span style={{
                  fontSize: 10,
                  color: "var(--text-ghost)",
                  marginLeft: "auto",
                  flexShrink: 0,
                  fontFamily: "monospace",
                }}>
                  {r.sector}
                </span>
              )}
            </div>
          ))}

          {!showEmpty && (
            <div style={{
              padding: "6px 16px",
              fontSize: 10,
              color: "var(--text-ghost)",
              fontFamily: "monospace",
              background: "var(--bg-elevated)",
              borderTop: "1px solid rgba(255,255,255,0.04)",
            }}>
              Enter to open - Arrows to select - Esc to close
            </div>
          )}
        </div>
      )}
    </div>
  );
}