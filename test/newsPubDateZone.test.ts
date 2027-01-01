/**
 * Zone-less news stamps are pinned to UTC at ingest (task news-pubdate-zone,
 * 2026-12-31). Live defect at `5794bfb2`: Investing News items
 * (`2026-12-31 08:12:24`) read "31 Dec 2026, 08:12 • 8h ago" on an IST
 * browser while the server had them 8 minutes old — the browser parsed the
 * zone-less stamp as local time.
 */
import { describe, expect, it } from 'vitest';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { minutesAgoFromPubDate, normalizeNewsPubDate } from '../lib/news/classify';

const NOW = Date.parse('2026-12-31T09:01:00.000Z');

/** Parse a stamp in a child Node process running under another time zone. */
function ageInZone(stamp: string, tz: string): number {
  const script = `console.log(Date.parse(process.argv[1]))`;
  const out = execFileSync(process.execPath, ['-e', script, stamp], { env: { ...process.env, TZ: tz }, encoding: 'utf8' });
  return Math.floor((NOW - Number(out.trim())) / 60000);
}

describe('normalizeNewsPubDate', () => {
  it('fail-first: a zone-less stamp parses to different instants in different zones; the normalised one does not', () => {
    const raw = '2026-12-31 08:53:04'; // 7 min 56 s before NOW when read as UTC
    expect(ageInZone(raw, 'UTC')).toBe(7);
    expect(ageInZone(raw, 'Asia/Kolkata') - ageInZone(raw, 'UTC')).toBe(5 * 60 + 30); // the live "8h ago" bug
    const fixed = normalizeNewsPubDate(raw);
    expect(fixed).toBe('2026-12-31T08:53:04Z');
    for (const tz of ['UTC', 'Asia/Kolkata', 'America/New_York']) {
      expect(ageInZone(fixed, tz), tz).toBe(7);
    }
    expect(minutesAgoFromPubDate(fixed, NOW)).toBe(7);
  });

  it('pins the two zone-less shapes; other shapes pass through untouched', () => {
    expect(normalizeNewsPubDate('2026-12-31 08:53:04')).toBe('2026-12-31T08:53:04Z');
    expect(normalizeNewsPubDate('2026-12-31 08:53')).toBe('2026-12-31T08:53Z');
    expect(normalizeNewsPubDate('2026-12-31T08:53:04')).toBe('2026-12-31T08:53:04Z');
    for (const zoned of [
      'Thu, 31 Dec 2026 08:57:44 GMT',
      'Thu, 31 Dec 2026 14:18:22 +0530',
      '2026-12-31T07:45:04.000Z',
      'Wed, 30 Dec 2026 13:03:00 +0000',
      'Dec 30, 2026 16:20 GMT',
      'Thu, 31 Dec 2026 08:53:04', // date-first but no year — left alone, never guessed
    ]) {
      expect(normalizeNewsPubDate(zoned), zoned).toBe(zoned);
    }
  });

  it('bites: empty and null stay empty — no stamp is invented', () => {
    expect(normalizeNewsPubDate('')).toBe('');
    expect(normalizeNewsPubDate('   ')).toBe('');
    expect(normalizeNewsPubDate(null)).toBe('');
    expect(normalizeNewsPubDate(undefined)).toBe('');
    expect(minutesAgoFromPubDate('', NOW)).toBeNull();
  });
});

describe('both ingest sites normalise the stamp', () => {
  const SERVER = readFileSync(join(process.cwd(), 'lib', 'news', 'server.ts'), 'utf8');

  it('the RSS and JSON ingest paths both call normalizeNewsPubDate', () => {
    expect(SERVER.match(/normalizeNewsPubDate\(/g)).toHaveLength(2); // the two ingest sites
    expect(SERVER).toContain("normalizeNewsPubDate(extractTag(itemXml, 'pubDate') || extractTag(itemXml, 'dc:date'))");
    expect(SERVER).toContain('normalizeNewsPubDate(item.pubDate.replace(');
  });
});
