import RishisClient from "./RishisClient";
import { resolveAiProvider } from "@/lib/ai/router";
import { listMethodologyDocs } from "@/lib/methodology";
import { buildDebateCards, type DebateCard } from "@/lib/investors/debateCards";
import { PERSONA_DISPLAY } from "@/lib/chat/registryDisplay";

export const dynamic = "force-dynamic";

/**
 * P4-SECONDARY-ROUTES: the Live Debate Arena's STANCE/BLIND-SPOT text is
 * read from the repo's documented data on the server — the methodology
 * docs (docs/methodology/*.md, the same files /methodology renders) plus the
 * client-safe persona projection. The docs are read at REQUEST time here
 * (the page is force-dynamic); when the filesystem does not carry them the
 * cards fall back to "Not documented" — nothing is invented.
 */
async function loadDebateCards(): Promise<Record<string, DebateCard>> {
  let docs: Awaited<ReturnType<typeof listMethodologyDocs>> = [];
  try {
    docs = await listMethodologyDocs();
  } catch {
    docs = [];
  }
  return buildDebateCards(PERSONA_DISPLAY, docs);
}

export default async function RishisPage() {
  const chatConfigured = resolveAiProvider() !== null;
  const debateCards = await loadDebateCards();
  return <RishisClient providerOnline={chatConfigured} debateCards={debateCards} />;
}
