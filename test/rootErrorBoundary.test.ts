/**
 * Root/global error boundaries — RENDERED runtime contract (Auditor HOLD
 * on #506, 2026-12-25; successor implementation on this branch).
 *
 * The original #506 tests were source-text assertions only: they could
 * not prove a sensitive error message/stack stays out of the rendered
 * output, nor exercise recovery. This suite renders both boundaries
 * with `react-dom/server` (the repo's existing convention — see
 * test/intelligenceEvidence.test.ts; no testing-library/jsdom in this
 * repo) and additionally walks the returned element tree to invoke the
 * actual reset callback.
 *
 * Contract pinned:
 *   - a distinctive synthetic error message AND stack never appear in
 *     rendered output; the Next.js `digest` (support reference) does;
 *   - user-facing copy is generic — in particular it must NOT guarantee
 *     that "session and saved data are unaffected" (unestablished);
 *   - recovery affordances exist and are wired: the Try Again button
 *     calls the provided `reset`, and a dashboard link to "/" exists;
 *   - logging is CLIENT-SIDE browser `console.error` (these are client
 *     components; `useEffect` runs in the browser, never on the server)
 *     and logs a bounded {name, digest} payload — never the raw error
 *     object with its message/stack (C30: comments/assertions describe
 *     actual runtime behavior).
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createElement } from 'react';
import { renderToString } from 'react-dom/server';

const hoisted = vi.hoisted(() => ({ effects: [] as Array<() => void> }));

// Capture effects instead of running them: SSR ignores effects, and the
// direct-call tree walk below invokes the captured callback manually so
// the logging wiring is exercised without a DOM.
vi.mock('react', async (importOriginal) => {
  const actual = await importOriginal<typeof import('react')>();
  return {
    ...actual,
    useEffect: (cb: () => void) => {
      hoisted.effects.push(cb);
    },
  };
});

import AppError from '@/app/error';
import GlobalError from '@/app/global-error';

const SECRET_MSG = 'SYNTHETIC-SECRET-MESSAGE-9f3a';
const SECRET_FRAME = 'SYNTHETIC-STACK-FRAME-9f3a';
const DIGEST = 'DIGEST-9f3a';

function syntheticError(): Error & { digest?: string } {
  const err = new Error(SECRET_MSG);
  err.stack = `Error: ${SECRET_MSG}\n    at ${SECRET_FRAME} (secret.ts:1:1)`;
  return Object.assign(err, { digest: DIGEST });
}

type El = { type: unknown; props: Record<string, unknown> };

function* walk(node: unknown): Generator<El> {
  if (Array.isArray(node)) {
    for (const n of node) yield* walk(n);
    return;
  }
  if (node && typeof node === 'object' && 'type' in node && 'props' in node) {
    const el = node as El;
    yield el;
    yield* walk(el.props?.children);
  }
}

const elementsOf = (tree: unknown) => [...walk(tree)];

beforeEach(() => {
  hoisted.effects.length = 0;
});

describe('app/error.tsx — rendered output contract', () => {
  it('never renders the raw message or stack; shows the digest instead', () => {
    const html = renderToString(createElement(AppError, { error: syntheticError(), reset: vi.fn() }));
    expect(html).not.toContain(SECRET_MSG);
    expect(html).not.toContain(SECRET_FRAME);
    expect(html).toContain(DIGEST);
  });

  it('makes no unsupported guarantee that session/saved data are unaffected', () => {
    const html = renderToString(createElement(AppError, { error: syntheticError(), reset: vi.fn() }));
    expect(html).not.toMatch(/unaffected/i);
    expect(html).not.toMatch(/session and saved data/i);
  });

  it('renders generic copy with a Try Again button and a dashboard link', () => {
    const html = renderToString(createElement(AppError, { error: syntheticError(), reset: vi.fn() }));
    expect(html).toContain('Something went wrong');
    expect(html).toContain('Try Again');
    expect(html).toContain('Return to Dashboard');
    expect(html).toContain('href="/"');
  });

  it('wires the Try Again button to the provided reset callback', () => {
    const reset = vi.fn();
    const tree = AppError({ error: syntheticError(), reset });
    const button = elementsOf(tree).find((el) => el.props.onClick === reset);
    expect(button, 'a button wired to reset must exist in the tree').toBeTruthy();
    (button!.props.onClick as () => void)();
    expect(reset).toHaveBeenCalledTimes(1);
  });

  it('logs client-side via console.error with a bounded payload (no raw error object, no message/stack)', () => {
    const error = syntheticError();
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      AppError({ error, reset: vi.fn() });
      expect(hoisted.effects.length).toBe(1);
      hoisted.effects[0]();
      expect(spy).toHaveBeenCalledTimes(1);
      const logged = spy.mock.calls[0]?.[1];
      expect(logged, 'the raw error object must not be the logged payload').not.toBe(error);
      expect(JSON.stringify(logged ?? null)).not.toContain(SECRET_MSG);
      expect(JSON.stringify(logged ?? null)).not.toContain(SECRET_FRAME);
      expect((logged as { digest?: string })?.digest).toBe(DIGEST);
    } finally {
      spy.mockRestore();
    }
  });
});

describe('app/global-error.tsx — rendered output contract', () => {
  it('renders its own document shell with the digest, never the raw internals', () => {
    const html = renderToString(createElement(GlobalError, { error: syntheticError(), reset: vi.fn() }));
    expect(html).toContain('<html');
    expect(html).toContain('<body');
    expect(html).toContain(DIGEST);
    expect(html).not.toContain(SECRET_MSG);
    expect(html).not.toContain(SECRET_FRAME);
  });

  it('wires reset to Try Again and offers a plain-anchor full navigation home', () => {
    const reset = vi.fn();
    const tree = GlobalError({ error: syntheticError(), reset });
    const els = elementsOf(tree);
    const button = els.find((el) => el.props.onClick === reset);
    expect(button, 'a button wired to reset must exist in the tree').toBeTruthy();
    (button!.props.onClick as () => void)();
    expect(reset).toHaveBeenCalledTimes(1);
    const home = els.find((el) => el.props.href === '/');
    expect(home, 'a home link/anchor with href="/" must exist').toBeTruthy();
    const html = renderToString(createElement(GlobalError, { error: syntheticError(), reset: vi.fn() }));
    expect(html).toContain('href="/"');
  });

  it('logs client-side via console.error with a bounded payload (no raw error object)', () => {
    const error = syntheticError();
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      GlobalError({ error, reset: vi.fn() });
      expect(hoisted.effects.length).toBe(1);
      hoisted.effects[0]();
      expect(spy).toHaveBeenCalledTimes(1);
      const logged = spy.mock.calls[0]?.[1];
      expect(logged, 'the raw error object must not be the logged payload').not.toBe(error);
      expect(JSON.stringify(logged ?? null)).not.toContain(SECRET_MSG);
      expect((logged as { digest?: string })?.digest).toBe(DIGEST);
    } finally {
      spy.mockRestore();
    }
  });
});

describe('comment honesty (C30) — no server-side logging claims', () => {
  it('neither boundary describes useEffect/console.error as server-side', async () => {
    const { readFileSync } = await import('node:fs');
    for (const file of ['app/error.tsx', 'app/global-error.tsx']) {
      const src = readFileSync(file, 'utf8');
      expect(src, `${file} must not claim server-side visibility`).not.toMatch(/server-side-visible|logged server-side|for server-side diagnosis/i);
      expect(src, `${file} must label the logging client-side`).toMatch(/client-side/i);
    }
  });
});
