// P2-STORYBOOK-DOCK: the Ask-Rishi handoff contract over the EXISTING
// /api/chat path (the INT-A9 request shape). Two facts drive this module:
//   - the route anchors to an insight ONLY when `insightRef` is a real A7
//     64-hex change key (the A9 reference rule in the intelligence chat-context module); an
//     ABSENT reference is plain chat. The dock has no A7 artifact, so it
//     sends NO insightRef — never an invented key (that would 400/404) and
//     never a prompt smuggled through the reference channel. The verbatim
//     context rides the user turn (`message`), the only place user text may
//     enter (prompt-injection hygiene).
//   - the wire reads `text` + `provenance` (lib/ai/schemas.ChatWireSchema).
// No auth, quota, pricing or burst logic lives here — the route owns all of it.
import { istDate } from './facts';

export const MAX_MESSAGE_CHARS = 2000; // the route's own limit

export interface AskContextParts {
  tag: string;
  date: string | null;
  numbers: ReadonlyArray<{ label: string; value: string; unit?: string | null }>;
  source: string | null;
}
/** "Tag · date · Label value unit · … · Source: x" — verbatim numbers/units;
 *  null parts are dropped (never the string "null"). */
export function rollUpAskRishiContext(p: AskContextParts): string {
  const parts: string[] = [p.tag];
  if (typeof p.date === 'string' && p.date) parts.push(p.date);
  for (const n of p.numbers ?? []) {
    if (!n || typeof n.value !== 'string' || !n.value) continue;
    parts.push(`${n.label} ${n.value}${typeof n.unit === 'string' && n.unit ? ` ${n.unit}` : ''}`);
  }
  if (typeof p.source === 'string' && p.source) parts.push(`Source: ${p.source}`);
  return parts.join(' · ');
}

export interface ChatRequestBody { personaId: string; message: string; symbol: string }
/** The /api/chat contract, bounded exactly like the route (≤ 2000 chars). */
export function buildChatRequestBody(args: { personaId: string; message: string; symbol: string }): ChatRequestBody {
  return { personaId: args.personaId, message: args.message.trim().slice(0, MAX_MESSAGE_CHARS), symbol: args.symbol };
}

export type ParsedChat =
  | { phase: 'answered'; text: string; detail: string[] }
  | { phase: 'refused'; text: string; detail: string[] }
  | { phase: 'unavailable'; text: string; detail: string[] }
  | { phase: 'challenge'; text: string; detail: string[] };

function str(v: unknown): string | null { return typeof v === 'string' && v ? v : null; }

/** The evidence/detail the API already returns (provenance, verified
 *  claims, commentary, rejections, tool calls) — or an honest empty line. */
export function provenanceDetail(p: unknown): string[] {
  if (!p || typeof p !== 'object') return ['no detail returned'];
  const prov = p as Record<string, unknown>;
  const lines: string[] = [];
  const provider = str(prov.provider), model = str(prov.model);
  if (provider || model) lines.push(`Provider ${provider ?? '—'} · model ${model ?? '—'}`);
  const generated = str(prov.generatedAt);
  if (generated) lines.push(`Generated ${generated} (UTC)`);
  if (typeof prov.grounded === 'boolean') {
    lines.push(`Grounded: ${prov.grounded ? 'yes' : 'no'} · claims verified: ${prov.claimsVerified === true ? 'yes' : 'no'} · mode ${str(prov.groundingMode) ?? '—'}`);
  }
  if (Array.isArray(prov.claims)) {
    for (const c of prov.claims as Array<Record<string, unknown>>) {
      if (!c || typeof c.claim !== 'string') continue;
      const ids = Array.isArray(c.evidenceIds) ? (c.evidenceIds as unknown[]).filter((x) => typeof x === 'string') : [];
      lines.push(`Claim: ${c.claim}${ids.length ? ` (evidence ${ids.join(', ')})` : ''}`);
    }
  }
  const commentary = str(prov.commentary);
  if (commentary) lines.push(`Model commentary — not verified: ${commentary}`);
  if (Array.isArray(prov.groundingRejections)) for (const r of prov.groundingRejections as unknown[]) if (typeof r === 'string') lines.push(`Grounding rejection: ${r}`);
  if (Array.isArray(prov.toolCalls)) {
    for (const tc of prov.toolCalls as Array<Record<string, unknown>>) if (tc && typeof tc.tool === 'string') lines.push(`Tool call ${tc.tool}: ${String(tc.status)}`);
  }
  return lines.length ? lines : ['no detail returned'];
}

/** Map a /api/chat response onto the four honest dock states. A refusal is
 *  rendered AS the refusal (the route's `error` text verbatim, never
 *  reworded, never retried). */
export function parseChatResponse(status: number, data: unknown): ParsedChat {
  const d = data && typeof data === 'object' ? (data as Record<string, unknown>) : null;
  if (status === 429 && d && d.challengeRequired === true) return { phase: 'challenge', text: '', detail: [] };
  if (status < 200 || status >= 300) {
    return { phase: 'refused', text: str(d?.error) ?? 'The question could not be answered right now.', detail: [] };
  }
  const text = str(d?.text);
  if (!text) return { phase: 'unavailable', text: '', detail: [] };
  return { phase: 'answered', text, detail: provenanceDetail(d?.provenance) };
}

/** The handoff context for a Pro KPI card — verbatim label/value/unit. */
export function kpiContext(label: string, value: string, unit: string | null, dateMs: number | null): string {
  return rollUpAskRishiContext({ tag: 'KPI', date: istDate(dateMs), numbers: [{ label, value, unit }], source: null });
}
