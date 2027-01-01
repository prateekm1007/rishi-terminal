"use client";

/**
 * The desk's overlays (token: pulse-v7-desk-chrome) — the surfaces that
 * mount only while open (the command palette, the 60-Sec Brief modal, the
 * signal inspector) plus the always-present live-region toast. Mounted at
 * the end of the pulse root so the first byte carries no dialog.
 */

import type { DeskChrome } from "./useDeskChrome";
import { CommandPalette } from "./CommandPalette";
import { BriefModal } from "./BriefModal";
import { SignalInspector } from "./SignalInspector";
import { DeskToast } from "./DeskToast";

export function DeskOverlays({ desk }: { desk: DeskChrome }) {
  const inspected = desk.inspected;
  return (
    <>
      {desk.paletteOpen && (
        <CommandPalette items={desk.paletteItems} onClose={desk.closePalette} onRun={desk.runPaletteItem} />
      )}
      {desk.briefOpen && (
        <BriefModal
          brief={desk.brief}
          onClose={desk.closeBrief}
          onJumpGlobal={() => desk.goTo("/pulse?tab=global")}
          onCopy={desk.copyBriefSummary}
        />
      )}
      {desk.inspectKey !== null && (
        <SignalInspector
          signal={inspected}
          index={desk.index}
          pinned={inspected !== null && desk.pins.includes(inspected.id)}
          onPin={() => {
            if (inspected) desk.togglePin(inspected.id);
          }}
          onClose={desk.closeInspect}
          onOpenDesk={desk.openDesk}
        />
      )}
      <DeskToast message={desk.toast.message} visible={desk.toast.visible} />
    </>
  );
}
