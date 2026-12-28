/** 2-axis status model (Slide 05). Color is never the only cue. */

export type ProvenanceKind = "SEEDED" | "REFERENCE";

export type ObservationStatus =
  | "LIVE"
  | "DELAYED"
  | "CACHED"
  | "RESEARCH"
  | "STALE"
  | "UNAVAILABLE";

export type BlockedGate = "Auth Required" | "Missing Quote" | "Provider Offline";

export type ReadinessState =
  | { kind: "VERIFIED" }
  | { kind: "INCOMPLETE"; missing: string[] }
  | { kind: "NO_VERDICT"; reason: string }
  | { kind: "BLOCKED"; gate: BlockedGate };

export type BadgeBorder = "solid" | "dashed" | "dotted";

export function observationBorder(status: ObservationStatus): BadgeBorder {
  if (status === "UNAVAILABLE") return "dotted";
  if (status === "LIVE") return "solid";
  return "dashed";
}

export function provenanceBorder(_kind: ProvenanceKind): BadgeBorder {
  return "dashed";
}

export function readinessBorder(state: ReadinessState): BadgeBorder {
  if (state.kind === "NO_VERDICT") return "dashed";
  return "solid";
}

export function observationIcon(status: ObservationStatus): string {
  switch (status) {
    case "LIVE":
      return "●";
    case "DELAYED":
      return "◐";
    case "CACHED":
      return "▣";
    case "RESEARCH":
      return "◇";
    case "STALE":
      return "▲";
    case "UNAVAILABLE":
      return "—";
  }
}

export function provenanceIcon(kind: ProvenanceKind): string {
  return kind === "SEEDED" ? "◇" : "□";
}

export function readinessIcon(state: ReadinessState): string {
  switch (state.kind) {
    case "VERIFIED":
      return "✓";
    case "INCOMPLETE":
      return "◌";
    case "NO_VERDICT":
      return "○";
    case "BLOCKED":
      return "■";
  }
}

export function readinessLabel(state: ReadinessState): string {
  switch (state.kind) {
    case "VERIFIED":
      return "VERIFIED";
    case "INCOMPLETE":
      return "INCOMPLETE";
    case "NO_VERDICT":
      return "NO VERDICT";
    case "BLOCKED":
      return `BLOCKED: ${state.gate}`;
  }
}

/** LIVE must never sit next to an em dash. */
export function assertLiveNotDashed(status: ObservationStatus, valueText: string): void {
  if (status === "LIVE" && (valueText.trim() === "—" || valueText.trim() === "-")) {
    throw new Error("LIVE must never render next to an em dash");
  }
}
