import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { THEME_PRESETS } from "../lib/theme";

const css = readFileSync("app/globals.css", "utf8");

function hexToRgb(hex: string): [number, number, number] {
  const h = hex.replace("#", "");
  return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
}

function lum(hex: string): number {
  const [r, g, b] = hexToRgb(hex).map((c) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  }) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(a: string, b: string): number {
  const L1 = lum(a);
  const L2 = lum(b);
  const [hi, lo] = L1 > L2 ? [L1, L2] : [L2, L1];
  return (hi + 0.05) / (lo + 0.05);
}

function token(block: string, name: string): string {
  const matches = [...block.matchAll(new RegExp(`${name}:\\s*(#[0-9A-Fa-f]{6})`, "g"))];
  const m = matches.at(-1);
  if (!m) throw new Error(`missing ${name}`);
  return m[1];
}

function themeBlock(preset: string): string {
  if (preset === "emerald-light") {
    const root = css.indexOf(":root,");
    return css.slice(root, css.indexOf('[data-theme="emerald-dark"]'));
  }
  const start = css.indexOf(`[data-theme="${preset}"]`);
  const next = css.indexOf("[data-theme=", start + 1);
  return css.slice(start, next === -1 ? start + 800 : next);
}

describe("V3 semantic theme tokens", () => {
  it("declares all four presets and the emerald-light default hex values", () => {
    for (const preset of THEME_PRESETS) {
      expect(css).toContain(preset === "emerald-light" ? "--accent: #047857" : `[data-theme="${preset}"]`);
    }
    expect(css).toContain("--bg-canvas: #f4f7f5"); // V8.1 Master Storybook canvas
    expect(css).toContain("--warn-fg: #92400e"); // original value kept: AA even at the banner's 85% text opacity
    expect(css).toContain("--accent: #047857");
  });

  it("keeps accent and warn as different tokens", () => {
    expect(css).toMatch(/--accent:\s*#047857/);
    expect(css).toMatch(/--warn-fg:\s*#92400e/);
    expect("#047857").not.toBe("#92400e");
  });

  for (const preset of THEME_PRESETS) {
    it(`${preset} primary and muted text meet WCAG 2.2 AA`, () => {
      const block = themeBlock(preset);
      const surface = token(block, "--bg-surface");
      const primary = token(block, "--text-primary");
      const muted = token(block, "--text-muted");
      const accent = token(block, "--accent");
      expect(contrast(primary, surface)).toBeGreaterThanOrEqual(4.5);
      expect(contrast(muted, surface)).toBeGreaterThanOrEqual(4.5);
      expect(contrast(accent, surface)).toBeGreaterThanOrEqual(3);
    });
  }
});
