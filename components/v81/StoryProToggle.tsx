"use client";

/**
 * <StoryProToggle> — the shared "Story Mode / Lab Pro" (and the asset
 * pages' "Story Mode / Pro Mode") segmented control. Controlled: the page
 * owns the value so the choice can drive real rendering on both sides.
 * "Story" is the default — the calm narrative first, evidence on demand.
 */
export function StoryProToggle({
  value,
  onChange,
  labels = { story: "Story Mode", pro: "Lab Pro" },
  ariaLabel = "View mode",
}: {
  value: "story" | "pro";
  onChange: (next: "story" | "pro") => void;
  labels?: { story: string; pro: string };
  ariaLabel?: string;
}) {
  return (
    <div className="v81 seg" role="group" aria-label={ariaLabel} data-story-pro={value}>
      <button type="button" aria-pressed={value === "story"} className={value === "story" ? "active" : ""} onClick={() => onChange("story")}>
        {labels.story}
      </button>
      <button type="button" aria-pressed={value === "pro"} className={value === "pro" ? "active" : ""} onClick={() => onChange("pro")}>
        {labels.pro}
      </button>
    </div>
  );
}
