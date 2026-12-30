/**
 * lib/economistLens.ts — the ONE Economist Lens vocabulary (v8.1 Master
 * Storybook §4.C), shared by the selector (components/v81/EconomistLens),
 * the Economy Plus reads (lib/pulse/lens) and every tab that filters by
 * philosopher. The key is the wire/persisted form; the label is what the
 * reader sees. Rule 14: one owner of the vocabulary.
 */

export type LensKey = "none" | "all" | "hayek" | "friedman" | "keynes";
export type NamedLens = Exclude<LensKey, "none" | "all">;

export const LENS_ORDER: readonly LensKey[] = ["none", "all", "hayek", "friedman", "keynes"] as const;
export const NAMED_LENSES: readonly NamedLens[] = ["hayek", "friedman", "keynes"] as const;

export const LENS_LABEL: Record<LensKey, string> = {
  none: "None",
  all: "All",
  hayek: "Hayek",
  friedman: "Friedman",
  keynes: "Keynes",
};

export function isLensKey(v: unknown): v is LensKey {
  return typeof v === "string" && (LENS_ORDER as readonly string[]).includes(v);
}

/**
 * Parse a persisted/URL lens value. Values saved before the vocabulary was
 * unified were the capitalised labels ("Hayek"), so those are accepted and
 * normalised rather than discarded; anything else is "none".
 */
export function parseLensKey(v: unknown): LensKey {
  if (isLensKey(v)) return v;
  if (typeof v === "string") {
    const k = v.toLowerCase();
    if (isLensKey(k)) return k;
  }
  return "none";
}
