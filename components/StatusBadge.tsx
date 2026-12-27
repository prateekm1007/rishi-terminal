"use client";

import {
  observationBorder,
  observationIcon,
  provenanceBorder,
  provenanceIcon,
  readinessBorder,
  readinessIcon,
  readinessLabel,
  type ObservationStatus,
  type ProvenanceKind,
  type ReadinessState,
} from "@/lib/statusBadge";

type StatusBadgeProps =
  | { axis: "provenance"; kind: ProvenanceKind }
  | { axis: "observation"; status: ObservationStatus; valueText?: string }
  | { axis: "readiness"; state: ReadinessState }
  | { axis: "matured" };

export function StatusBadge(props: StatusBadgeProps) {
  if (props.axis === "provenance") {
    const border = provenanceBorder(props.kind);
    return (
      <span
        className={`status-badge status-badge--${border} status-badge--${props.kind.toLowerCase()}`}
        data-badge-axis="provenance"
        data-badge-kind={props.kind}
      >
        <span aria-hidden="true">{provenanceIcon(props.kind)}</span>
        <span>{props.kind}</span>
      </span>
    );
  }

  if (props.axis === "observation") {
    if (props.status === "LIVE" && props.valueText && (props.valueText.trim() === "—" || props.valueText.trim() === "-")) {
      // Never render LIVE next to an em dash — fall back to UNAVAILABLE.
      return <StatusBadge axis="observation" status="UNAVAILABLE" />;
    }
    const border = observationBorder(props.status);
    return (
      <span
        className={`status-badge status-badge--${border} status-badge--${props.status.toLowerCase()}`}
        data-badge-axis="observation"
        data-badge-kind={props.status}
      >
        <span aria-hidden="true">{observationIcon(props.status)}</span>
        <span>{props.status}</span>
      </span>
    );
  }

  if (props.axis === "matured") {
    return (
      <span className="status-badge status-badge--dashed status-badge--matured" data-badge-axis="instrument" data-badge-kind="MATURED">
        <span aria-hidden="true">▲</span>
        <span>MATURED</span>
      </span>
    );
  }

  const border = readinessBorder(props.state);
  const label = readinessLabel(props.state);
  return (
    <span
      className={`status-badge status-badge--${border} status-badge--${props.state.kind.toLowerCase()}`}
      data-badge-axis="readiness"
      data-badge-kind={props.state.kind}
    >
      <span aria-hidden="true">{readinessIcon(props.state)}</span>
      <span>{label}</span>
    </span>
  );
}
