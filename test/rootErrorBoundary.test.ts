/**
 * Review finding #5 — root/global error boundaries.
 *
 * Before this task only `app/stock/[symbol]/error.tsx` existed; a throw in
 * any other route (or in the root layout/providers) produced Next.js's bare
 * default error screen with no recovery affordance, no shell, and no
 * support reference. These pins keep:
 *   - `app/error.tsx` present, a client boundary wired with `reset()`;
 *   - `app/global-error.tsx` present, rendering its OWN <html>/<body>
 *     (Next.js replaces the root layout with it — provider/CSS imports
 *     from the layout must NOT be assumed);
 *   - both free of raw-error rendering (Rule 10: no error.message/stack
 *     in the UI; the Next `digest` is the only identifier shown);
 *   - both reachable from the client graph without server-only imports
 *     (test/clientBoundary.test.ts walks the same graph independently).
 */
import { describe, expect, it } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';

const REPO = path.resolve(__dirname, '..');
const errorSrc = readFileSync(path.join(REPO, 'app/error.tsx'), 'utf8');
const globalSrc = readFileSync(path.join(REPO, 'app/global-error.tsx'), 'utf8');

describe('finding #5 — app/error.tsx (root segment boundary)', () => {
  it('exists and is a client component', () => {
    expect(existsSync(path.join(REPO, 'app/error.tsx'))).toBe(true);
    expect(errorSrc.startsWith("'use client'")).toBe(true);
  });

  it('wires reset() as the recovery affordance and links home', () => {
    expect(errorSrc).toContain('reset: () => void');
    expect(errorSrc).toContain('onClick={reset}');
    expect(errorSrc).toContain('href="/"');
  });

  it('never renders raw error internals (stack/message) — digest only', () => {
    expect(errorSrc).not.toContain('error.stack');
    expect(errorSrc).not.toContain('{error.message');
    expect(errorSrc).toContain('error.digest');
  });

  it('logs the full error for server-side diagnosis', () => {
    expect(errorSrc).toContain('console.error');
  });

  it('imports no server-only module into the client boundary', () => {
    expect(errorSrc).not.toContain("from 'server-only'");
    expect(errorSrc).not.toContain('@/lib/scoring');
    expect(errorSrc).not.toContain('@/lib/consensus');
  });
});

describe('finding #5 — app/global-error.tsx (root-layout failure boundary)', () => {
  it('exists and is a client component', () => {
    expect(existsSync(path.join(REPO, 'app/global-error.tsx'))).toBe(true);
    expect(globalSrc.startsWith("'use client'")).toBe(true);
  });

  it('renders its own <html>/<body> (Next.js replaces the root layout)', () => {
    expect(globalSrc).toContain('<html lang="en">');
    expect(globalSrc).toContain('<body');
    expect(globalSrc).toContain('</body>');
    expect(globalSrc).toContain('</html>');
  });

  it('depends on no layout-provided module (providers/CSS may be the failure)', () => {
    expect(globalSrc).not.toContain('@/lib/supabase');
    expect(globalSrc).not.toContain('@/lib/scoring');
    expect(globalSrc).not.toContain('@/lib/consensus');
    expect(globalSrc).not.toMatch(/import\s+[^'\n]*\.css/);
    expect(globalSrc).not.toContain("from 'next/link'");
  });

  it('offers reset() and a plain-anchor full navigation home', () => {
    expect(globalSrc).toContain('onClick={reset}');
    expect(globalSrc).toContain('<a');
    expect(globalSrc).toContain('href="/"');
  });

  it('never renders raw error internals (stack/message) — digest only', () => {
    expect(globalSrc).not.toContain('error.stack');
    expect(globalSrc).not.toContain('{error.message');
    expect(globalSrc).toContain('error.digest');
    expect(globalSrc).toContain('console.error');
  });
});
