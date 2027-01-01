"use client";

/**
 * The 60-Sec Brief modal (token: pulse-v7-desk-chrome) — the three beats
 * the shared brief builder computes (lib/pulse/desk/brief.ts), the jump to
 * the Global divergence chart and Copy Brief Summary. Modal semantics:
 * role="dialog" aria-modal="true", labelled by its heading; focus moves in
 * and returns to the opener; Esc and a backdrop click close it.
 */

import type { MouseEvent } from "react";
import type { DeskBrief } from "@/lib/pulse/desk/brief";
import { useDialogFocus } from "./useDialogFocus";

export interface BriefModalProps {
  brief: DeskBrief;
  onClose: () => void;
  onJumpGlobal: () => void;
  onCopy: () => void;
}

function BeatText({ beat }: { beat: DeskBrief["beats"][number] }) {
  return (
    <p className="pb-p pvd-brief-text">
      {beat.segments.map((segment, i) =>
        segment.strong ? (
          <strong key={i} className={segment.tone === "up" ? "pb-up" : segment.tone === "down" ? "pb-down" : undefined}>
            {segment.text}
          </strong>
        ) : (
          <span key={i}>{segment.text}</span>
        ),
      )}
    </p>
  );
}

export function BriefModal({ brief, onClose, onJumpGlobal, onCopy }: BriefModalProps) {
  const backdropRef = useDialogFocus();
  const onBackdropMouseDown = (event: MouseEvent<HTMLDivElement>) => {
    if (event.target === event.currentTarget) onClose();
  };
  return (
    <div className="pvd-modal-backdrop open" ref={backdropRef} onMouseDown={onBackdropMouseDown}>
      <div className="pvd-modal-card" id="briefModal" role="dialog" aria-modal="true" aria-labelledby="briefModalTitle">
        <div className="pvd-modal-head">
          <div>
            <p className="pb-mono pb-mute pvd-modal-kicker">{brief.snapshotLine}</p>
            <h2 id="briefModalTitle" className="pvd-modal-title">
              Your 60-Second Brief
            </h2>
          </div>
          <button type="button" className="pvd-util-btn" onClick={onClose}>
            Close
          </button>
        </div>
        <div className="pvd-brief-steps">
          {brief.beats.map((beat) => (
            <div className={`pvd-brief-step${beat.withheld ? " pvd-withheld" : ""}`} key={beat.label}>
              <p className="pvd-brief-step-kicker">{beat.kicker}</p>
              <BeatText beat={beat} />
            </div>
          ))}
        </div>
        <div className="pvd-modal-actions">
          <button type="button" className="pvd-util-btn pvd-accent-btn" onClick={onJumpGlobal}>
            Inspect Global Divergence →
          </button>
          <button type="button" className="pvd-util-btn" onClick={onCopy}>
            Copy Brief Summary
          </button>
        </div>
      </div>
    </div>
  );
}
