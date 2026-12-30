import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { FOOTER_STRIP_COLORS } from '../components/ui/LegalDisclaimer';

/**
 * WCAG 2.1 contrast helpers (no runtime dependency — mirrors the spec formula).
 * https://www.w3.org/WAI/WCAG21/#contrast-ratiomath
 */
function channelToLinear(c8: number): number {
  const c = c8 / 255;
  return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
}

function relativeLuminance(hex: string): number {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) throw new Error(`not a #rrggbb color: ${hex}`);
  const n = parseInt(m[1], 16);
  const r = channelToLinear((n >> 16) & 0xff);
  const g = channelToLinear((n >> 8) & 0xff);
  const b = channelToLinear(n & 0xff);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contrastRatio(fg: string, bg: string): number {
  const l1 = relativeLuminance(fg);
  const l2 = relativeLuminance(bg);
  const [hi, lo] = l1 >= l2 ? [l1, l2] : [l2, l1];
  return (hi + 0.05) / (lo + 0.05);
}

const CSS = readFileSync(resolve(__dirname, '../app/globals.css'), 'utf8');

/** The LAST `html[data-theme="<name>"] { … }` block is the one that wins the cascade. */
function effectiveThemeBlock(theme: string): string {
  // The selector may be a list (the light block also covers `html:not([data-theme])`).
  const re = new RegExp(`html\\[data-theme="${theme}"\\][^{]*\\{([\\s\\S]*?)\\n\\}`, 'g');
  // Only token blocks qualify (descendant rules like
  // `html[data-theme="x"] .card {…}` also match the selector prefix).
  let last: string | null = null;
  let m: RegExpExecArray | null;
  while ((m = re.exec(CSS)) !== null) if (/--text-secondary\s*:/.test(m[1])) last = m[1];
  if (last === null) throw new Error(`no html[data-theme="${theme}"] token block in globals.css`);
  return last;
}

function tokenValue(block: string, token: string): string {
  const m = new RegExp(`${token}\\s*:\\s*(#[0-9a-f]{6})\\b`, 'i').exec(block);
  if (!m) throw new Error(`token ${token} is not a #rrggbb literal in this theme block`);
  return m[1];
}

const THEMES = ['emerald-light', 'emerald-dark', 'saffron-light', 'saffron-dark'] as const;

/**
 * Audit retest 2026-10-02, finding C.2: the persistent footer disclaimer strip
 * failed color-contrast on EVERY page. The original fix pinned ONE hardcoded
 * pair — which is exactly why the strip later rendered a light background
 * under dark-theme text (1.04:1) once themes were introduced.
 *
 * v8.1: the strip follows theme tokens, and this test resolves those tokens
 * from the effective theme block for EVERY preset, so the pair that actually
 * renders must clear 4.5:1 in each theme (10px fine print needs the full ratio).
 */
describe('footer disclaimer strip contrast (LegalDisclaimer)', () => {
  it('follows theme tokens (never a single hardcoded pair)', () => {
    expect(FOOTER_STRIP_COLORS.text).toMatch(/^var\(--[a-z-]+\)$/);
    expect(FOOTER_STRIP_COLORS.background).toMatch(/^var\(--[a-z-]+\)$/);
  });

  for (const theme of THEMES) {
    it(`meets WCAG AA contrast (>= 4.5:1) in ${theme}`, () => {
      const block = effectiveThemeBlock(theme);
      const fg = tokenValue(block, '--text-secondary');
      const bg = tokenValue(block, '--bg-elevated');
      const ratio = contrastRatio(fg, bg);
      expect(
        ratio,
        `${theme}: footer text ${fg} on ${bg} = ${ratio.toFixed(2)}:1 (need >= 4.5:1)`
      ).toBeGreaterThanOrEqual(4.5);
    });
  }
});
