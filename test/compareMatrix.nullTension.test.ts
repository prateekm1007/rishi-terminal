/**
 * Task 2 (coder directions, 2026-12-27) — COMPARE MATRIX null-verdict
 * render.
 *
 * THE LIVE DEFECT: components/lab/CompareTab.tsx rendered the tension cell
 * as `{e.tension.split(' ')[0]}`. After F007/D1 the verdict gate suppresses
 * every derived judgement on seed data, so `row.tension` is `null` for
 * every stock in the seed universe and `.split` threw
 * `TypeError: Cannot read properties of null (reading 'split')` on the
 * FIRST added symbol — the Tab crashed into the lab's error boundary
 * before a comparison could be read. The spread cell printed the raw
 * value, so an unobserved spread rendered as `null` text.
 *
 * WHY THE OLD TEST MISSED IT: test/pr-s.compareNullRender.test.ts
 * re-implements the helpers beside the component and asserts on the
 * re-implementations — it never rendered the component, so it stayed
 * green while the real code path threw. This file renders the REAL row
 * component the tab uses.
 *
 * Contract (C1/rule 16): an unobserved tension/spread/topBull/topBear
 * renders "—"; nothing renders "null", "undefined" or "NaN"; and a REAL
 * spread still renders its number (positive control).
 */
import { describe, expect, it } from "vitest";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";

import {
  CompareMatrixRow,
  type CompareMatrixRowModel,
} from "@/components/lab/CompareMatrixRow";

/** A row shaped exactly as CompareTab's `enriched` builds one for a
 *  seed-quality symbol after the verdict gate suppressed everything. */
function suppressedRow(symbol: string, index: number): CompareMatrixRowModel {
  return {
    symbol,
    sector: index === 0 ? "IT" : "IT",
    live: null,
    changePct: null,
    mktcap: 0,
    consensus: null,
    pe: null,
    pb: null,
    roe: null,
    roce: null,
    de: null,
    fcfYield: null,
    tension: null,
    tensionSpread: null,
    topBull: null,
    topBear: null,
  };
}

const render = (rows: CompareMatrixRowModel[]) =>
  renderToStaticMarkup(
    React.createElement(
      "table",
      null,
      React.createElement(
        "tbody",
        null,
        ...rows.map((r, i) => React.createElement(CompareMatrixRow, { key: r.symbol, row: r, index: i })),
      ),
    ),
  );

describe("Task 2 — the Compare matrix renders a verdict-less stock instead of crashing", () => {
  it("adds TCS alone (consensus/tension/spread all null) and renders — not a TypeError", () => {
    // RED pre-fix: `e.tension.split(' ')` on null threw here.
    const html = render([suppressedRow("TCS", 0)]);
    expect(html).toContain("TCS");
    expect(html).toContain("\u2014"); // the em-dash cell
    expect(html).not.toContain("null");
    expect(html).not.toContain("undefined");
    expect(html).not.toContain("NaN");
  });

  it("then adds INFY beside TCS — both rows render side by side", () => {
    const html = render([suppressedRow("TCS", 0), suppressedRow("INFY", 1)]);
    expect(html).toContain("TCS");
    expect(html).toContain("INFY");
    // Two tension cells, both honestly empty.
    expect((html.match(/\u2014/g) ?? []).length).toBeGreaterThan(1);
    expect(html).not.toContain("null");
  });

  it("an absent top bull/bear renders — (never 'undefined')", () => {
    const html = render([suppressedRow("TCS", 0)]);
    expect(html).not.toMatch(/>\s*undefined\s*</);
  });

  it("positive control: a REAL spread and verdict still render their numbers", () => {
    const scored: CompareMatrixRowModel = {
      ...suppressedRow("TCS", 0),
      consensus: 68,
      tension: "Moderate Disagreement",
      tensionSpread: 42,
      topBull: "Warren Buffett",
      topBear: "George Soros",
    };
    const html = render([scored]);
    expect(html).toContain("68");
    expect(html).toContain("Moderate");
    expect(html).toContain("(42)");
    expect(html).toContain("Warren");
    expect(html).toContain("George"); // the bear cell renders the given name only
  });

  it("a spread of exactly 0 is a measured zero — it renders 0, not —", () => {
    // C36: an observed zero must stay visually distinct from "not observed".
    const zeroSpread: CompareMatrixRowModel = {
      ...suppressedRow("TCS", 0),
      consensus: 55,
      tension: "Unanimous Council",
      tensionSpread: 0,
    };
    const html = render([zeroSpread]);
    expect(html).toContain("(0)");
  });
});
