/**
 * Both news ingest paths decode HTML entities (task news-xml-entities,
 * 2026-12-31). Live defect: a Google News (JSON path) headline `S&amp;P 500
 * …` rendered literally as `S&amp;P 500` on `/news` — the RSS path decodes
 * via `decodeHtml`, the JSON path did not.
 *
 * The server module guards `server-only` and fetches on load, so it is not
 * unit-importable; the pins below assert the JSON path goes through the same
 * decoder the RSS path uses, and that the decoder maps the XML-mandatory
 * entities.
 */
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const SERVER = readFileSync(join(process.cwd(), 'lib', 'news', 'server.ts'), 'utf8');

describe('news ingest decodes entities on BOTH paths', () => {
  it('bites: the JSON path does not use the raw headline — it goes through decodeHtml (the same decoder the RSS path uses)', () => {
    expect(SERVER).not.toContain('const headline = item.headline.replace(');
    expect(SERVER).toContain('const headline = decodeHtml(item.headline.replace(');
    expect(SERVER).toContain('summary: decodeHtml((item.summary ?? "")');
    // positive control: the decoder exists, with the entity set the live offender needed
    expect(SERVER).toMatch(/function decodeHtml\(input: string\): string \{/);
    expect(SERVER).toContain(".replace(/&amp;/g, '&')");
  });

  it('the decoder maps the XML-mandatory entities plus nbsp', () => {
    for (const ent of ['&amp;', '&lt;', '&gt;', '&quot;', '&apos;', '&nbsp;']) {
      expect(SERVER, ent).toContain(ent);
    }
  });
});
