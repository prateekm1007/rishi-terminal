/**
 * #619 P1-6 — the index strip's scheduled refresh, restored.
 *
 * The parallel lane found the strip had lost its scheduled driver at the
 * EventBridge cutover (the GitHub cron's legs retired with it; the warm
 * task ran quote slices only). This suite pins the warm wrapper's
 * contract: coalesced (one refresh at a time), both licensed legs fetched,
 * the snapshot written with the ingestion row logged, and a dead leg
 * still writing the honest partial snapshot (never a throw).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const fetchNiftyMock = vi.fn();
const fetchSensexMock = vi.fn();
const writeMock = vi.fn();
const logIngestionMock = vi.fn();

vi.mock("@/lib/markets/indexStrip", () => ({
  deriveIndexStripSnapshot: (nifty: unknown, sensex: unknown, at: string) => ({
    at,
    rows: [nifty, sensex].filter(Boolean),
  }),
  fetchNiftyFromNse: () => fetchNiftyMock(),
  fetchSensexFromBse: () => fetchSensexMock(),
}));

vi.mock("@/lib/markets/indexStripStore", () => ({
  writeIndexStripSnapshot: (snap: unknown) => writeMock(snap),
}));

vi.mock("@/lib/services/ingestion", () => ({
  logIngestion: (p: unknown) => logIngestionMock(p),
}));

import { refreshIndexStrip } from "@/lib/markets/indexStripWarm";

const NIFTY = { symbol: "NIFTY 50", value: 25365.8 };
const SENSEX = { symbol: "SENSEX", value: 82519.08 };

beforeEach(() => {
  fetchNiftyMock.mockReset().mockResolvedValue(NIFTY);
  fetchSensexMock.mockReset().mockResolvedValue(SENSEX);
  writeMock.mockReset().mockResolvedValue(undefined);
  logIngestionMock.mockReset().mockResolvedValue(undefined);
});

afterEach(() => {
  vi.resetModules();
});

describe("refreshIndexStrip — the strip's scheduled refresh (#619 P1-6)", () => {
  it("fetches both licensed legs, writes the snapshot, logs the ingestion row", async () => {
    const rows = await refreshIndexStrip();
    expect(rows).toBe(2);
    expect(fetchNiftyMock).toHaveBeenCalledTimes(1);
    expect(fetchSensexMock).toHaveBeenCalledTimes(1);
    expect(writeMock).toHaveBeenCalledTimes(1);
    expect(writeMock.mock.calls[0][0].rows).toEqual([NIFTY, SENSEX]);
    expect(logIngestionMock).toHaveBeenCalledWith(
      expect.objectContaining({ job_name: "index_strip", status: "success", records_out: 2 }),
    );
  });

  it("a dead leg writes the honest PARTIAL snapshot (never a throw)", async () => {
    fetchSensexMock.mockResolvedValue(null); // BSE leg dead
    const rows = await refreshIndexStrip();
    expect(rows).toBe(1);
    expect(logIngestionMock).toHaveBeenCalledWith(
      expect.objectContaining({ job_name: "index_strip", status: "partial", records_out: 1 }),
    );
  });

  it("coalesces: concurrent kicks share ONE in-flight refresh", async () => {
    let release: (() => void) | null = null;
    fetchNiftyMock.mockImplementation(
      () => new Promise<typeof NIFTY>(resolve => { release = () => resolve(NIFTY); }),
    );
    const p1 = refreshIndexStrip();
    const p2 = refreshIndexStrip();
    release!();
    expect(await p1).toBe(2);
    expect(await p2).toBe(2);
    expect(fetchNiftyMock).toHaveBeenCalledTimes(1);
  });
});
