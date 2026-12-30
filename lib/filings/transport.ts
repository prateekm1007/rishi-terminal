import { SITE_URL } from '@/lib/seo/site';
/**
 * lib/filings/transport — HTTP for the filings worker (D4B).
 *
 * The client says who it is. When NSE answers 401, 403 or 429 the run stops:
 * a refusal is settled with the exchange, not worked around in code.
 * Redirects are followed by hand so none can leave the exchange's own hosts.
 */

const ALLOWED_HOSTS: ReadonlySet<string> = new Set([
  "www.nseindia.com",
  "www.nseindia.in",
  "nsearchives.nseindia.com",
  "nsearchives.nseindia.in",
]);

const HEADERS = {
  "User-Agent": `RishiTerminal-FilingsIngest/1.0 (+${SITE_URL})`,
  Accept: "application/json, application/pdf, application/xml, */*",
  Referer: "https://www.nseindia.com/",
} as const;

const TIMEOUT_MS = 45_000;
const MAX_BYTES = 40 * 1024 * 1024;
const MAX_REDIRECTS = 3;

export class SourceRefusedError extends Error {
  constructor(readonly status: number, url: string) {
    super(`the exchange refused the request: HTTP ${status} from ${new URL(url).host}`);
    this.name = "SourceRefusedError";
  }
}

/** No HTTP answer at all: DNS, connection or timeout. */
export class SourceUnreachableError extends Error {
  override name = "SourceUnreachableError";
}

export function isExchangeUrl(raw: string): boolean {
  try {
    const url = new URL(raw);
    return url.protocol === "https:" && url.port === "" && ALLOWED_HOSTS.has(url.hostname);
  } catch {
    return false;
  }
}

export async function fetchExchange(
  url: string,
  doFetch: typeof fetch = fetch,
  maxBytes: number = MAX_BYTES,
): Promise<Uint8Array> {
  let current = url;
  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    if (!isExchangeUrl(current)) throw new Error(`${current} is not an allowed exchange address`);
    let res: Response;
    try {
      res = await doFetch(current, { headers: HEADERS, redirect: "manual", signal: AbortSignal.timeout(TIMEOUT_MS) });
    } catch (err) {
      throw new SourceUnreachableError(`no answer from ${new URL(current).host}: ${err instanceof Error ? err.message : String(err)}`);
    }
    const location = res.headers.get("location");
    if (res.status >= 300 && res.status < 400 && location) {
      current = new URL(location, current).href;
      continue;
    }
    if (res.status === 401 || res.status === 403 || res.status === 429) throw new SourceRefusedError(res.status, current);
    if (!res.ok) throw new Error(`HTTP ${res.status} from ${new URL(current).host}`);
    return readLimited(res, maxBytes);
  }
  throw new Error(`more than ${MAX_REDIRECTS} redirects from ${new URL(url).host}`);
}

async function readLimited(res: Response, maxBytes: number): Promise<Uint8Array> {
  const chunks: Uint8Array[] = [];
  let total = 0;
  const reader = res.body?.getReader();
  while (reader) {
    let part: ReadableStreamReadResult<Uint8Array>;
    try {
      part = await reader.read();
    } catch (err) {
      throw new SourceUnreachableError(`the download broke off: ${err instanceof Error ? err.message : String(err)}`);
    }
    if (part.done) break;
    total += part.value.byteLength;
    if (total > maxBytes) {
      await reader.cancel();
      throw new Error(`the response is larger than ${maxBytes} bytes`);
    }
    chunks.push(part.value);
  }
  return Buffer.concat(chunks);
}
