/**
 * The shell renders ONE semantic site footer with the standing links
 * (task site-footer, 2026-12-31). Founder Pass-2 audit: "No semantic
 * <footer> element and zero footer links (no Privacy, Terms, Pricing, or
 * Methodology links in bottom bar)."
 */
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const SHELL = readFileSync(join(process.cwd(), 'components', 'shell', 'AppShell.tsx'), 'utf8');
const CSS = readFileSync(join(process.cwd(), 'app', 'globals.css'), 'utf8');

describe('the shell footer', () => {
  it('bites: a semantic <footer> is rendered after <main>, inside the shell', () => {
    expect(SHELL).toContain('<footer className="shell-footer">');
    const mainIdx = SHELL.indexOf('<main className="shell-main">');
    const footerIdx = SHELL.indexOf('<footer className="shell-footer">');
    expect(mainIdx).toBeGreaterThan(-1);
    expect(footerIdx).toBeGreaterThan(mainIdx);
    // and it is the only footer ELEMENT in the shell (my own audit comment also
    // mentions the word — count element openings only)
    expect(SHELL.match(/<footer /g)?.length).toBe(1);
  });

  it('carries the four standing destinations the audit named', () => {
    for (const href of ['/pricing', '/methodology', '/privacy', '/terms']) {
      expect(SHELL, href).toContain(`<Link href="${href}">`);
    }
  });

  it('the footer copy keeps the standing disclaimers (free product, not advice, simulated personas)', () => {
    expect(SHELL).toContain('not investment advice');
    expect(SHELL).toContain('AI simulations');
    expect(SHELL).toContain('no tiers, no checkout');
  });

  it('the styles are theme-owned tokens, not hardcoded colors', () => {
    expect(CSS).toContain('.shell-footer {');
    expect(CSS).toMatch(/\.shell-footer-links a \{ color: var\(--text-secondary\)/);
    expect(CSS).toMatch(/\.shell-footer \{[\s\S]{0,400}?border-top: 1px solid var\(--border-subtle\)/);
  });
});
