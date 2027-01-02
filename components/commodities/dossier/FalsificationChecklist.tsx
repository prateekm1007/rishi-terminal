"use client";

// components/commodities/dossier/FalsificationChecklist.tsx — Commodities
// unified v8, sprint 3. Personal falsification notes: plain-text thesis
// breakers a user saves per instrument_id under rishi_comm_falsify_v1 through
// the repo's safe storage helpers (a blocked localStorage falls back to
// memory and never throws). This is a PERSONAL NOTE LIST — saved on this
// device only, not monitored, with no alert evaluated — and the card says so;
// server-evaluated tripwires are a separate system by the constitution.
// Notes render as text nodes, so markup typed into the field stays literal.
import { useEffect, useState } from "react";
import { useLanguage } from "@/lib/language";
import { appendFalsificationNote, readFalsificationNotes, writeFalsificationNotes } from "@/lib/commodities/falsificationNotes";

const FALSIFY = "commoditiesV8Dossier.falsify";

export function FalsificationChecklist({ instrumentId }: { instrumentId: string }) {
  const { t } = useLanguage();
  const [notes, setNotes] = useState<string[]>([]);
  const [text, setText] = useState("");

  // Saved notes are applied after mount so the server render and hydration
  // agree; a blocked storage simply reads as no notes.
  useEffect(() => {
    const id = setTimeout(() => setNotes(readFalsificationNotes()[instrumentId] ?? []), 0);
    return () => clearTimeout(id);
  }, [instrumentId]);

  const add = () => {
    setNotes(appendFalsificationNote(instrumentId, text));
    setText("");
  };
  const remove = (index: number) => {
    setNotes(writeFalsificationNotes(instrumentId, notes.filter((_, i) => i !== index)));
  };

  return (
    <div className="chart-shell" data-v8-falsify="true">
      <div className="cs-kicker">{t(`${FALSIFY}.kicker`)}</div>
      <h3>{t(`${FALSIFY}.title`)}</h3>
      <form className="v8d-falsify-form" onSubmit={(e) => { e.preventDefault(); add(); }}>
        <input
          type="text"
          value={text}
          maxLength={500}
          placeholder={t(`${FALSIFY}.placeholder`)}
          aria-label={t(`${FALSIFY}.placeholder`)}
          data-v8-falsify-input
          onChange={(e) => setText(e.target.value)}
        />
        <button type="submit" className="cu-btn btn-xs" data-v8-falsify-add disabled={text.trim().length === 0}>
          {t(`${FALSIFY}.add`)}
        </button>
      </form>
      {notes.length === 0 ? (
        <p className="dr-note" data-v8-falsify-empty>{t(`${FALSIFY}.empty`)}</p>
      ) : (
        <ul className="v8d-falsify-list">
          {notes.map((note, i) => (
            <li key={`${i}:${note}`} data-v8-falsify-note>
              <span className="v8d-falsify-text">{note}</span>
              <button type="button" className="v8d-falsify-remove" aria-label={t(`${FALSIFY}.remove`)} data-v8-falsify-remove onClick={() => remove(i)}>×</button>
            </li>
          ))}
        </ul>
      )}
      <div className="chart-note v8d-not-monitored" data-v8-not-monitored>{t(`${FALSIFY}.notMonitored`)}</div>
    </div>
  );
}
