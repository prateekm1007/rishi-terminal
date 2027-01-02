"use client";

// components/stocksUnified/DecisionJournal.tsx — dossier tab 9 "Story &
// Journal" (stocks-unified-v2 prototype: a per-instrument decision journal).
// Storage is the shared key `rishi_j_<instrument_id>` — isolated strictly by
// canonical instrument_id, sandbox-safe (memory fallback when storage throws).
// The note is the user's own text; nothing here evaluates or scores it.
import { useState } from "react";
import { journalKey, parseJournal } from "@/lib/stocksUnified/dossierTabStore";
import { setStorageValue, useStorageValue } from "@/lib/stocksUnified/useStorageValue";

export function DecisionJournal({ instrumentId, symbol }: { instrumentId: string; symbol: string }) {
  const key = journalKey(instrumentId);
  const saved = useStorageValue(key, parseJournal, null);
  const [draft, setDraft] = useState<string | null>(null);
  const text = draft ?? saved?.hyp ?? "";

  const save = () => {
    setStorageValue(key, JSON.stringify({ hyp: text, savedAt: new Date().toISOString() }));
  };

  return (
    <div className="su-journal" data-su-journal="ready" data-su-journal-key={key}>
      <label className="su-eyebrow" htmlFor="su-journal-hyp">Hypothesis for {symbol}</label>
      <textarea
        id="su-journal-hyp"
        rows={4}
        value={text}
        onChange={(e) => setDraft(e.target.value)}
        placeholder={`What would have to be true for a ${symbol} thesis — and what would disconfirm it?`}
      />
      <div className="su-journal-foot">
        <button type="button" className="su-btn su-btn-accent" onClick={save}>Save checkpoint</button>
        <span className="su-rail-note" data-su-journal-status={saved ? "saved" : "unsaved"}>
          {saved ? `Saved ${new Date(saved.savedAt).toLocaleDateString("en-IN", { timeZone: "Asia/Kolkata" })} · in this browser` : "Not saved yet · in this browser"}
        </span>
      </div>
    </div>
  );
}
