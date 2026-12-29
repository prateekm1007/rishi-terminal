import { getSessionUser } from "@/lib/auth/session";
import AlertsClient from "./AlertsClient";
import AlertsSamplePreview from "@/components/secondary/AlertsSamplePreview";
import { parseReplayDraft } from "@/lib/alerts/sampleRules";
import { StatusBadge } from "@/components/StatusBadge";

// P4-SECONDARY-ROUTES: the /alerts PAGE is public. An anonymous visitor
// (and an unreadable session — fail closed: treated as signed-out, so no
// user data can ever render) sees a calm, clearly-labelled SAMPLE rule
// preview plus a Sign-In CTA; a signed-in user keeps the existing
// server-side alerts UI unchanged. The API is NOT weakened: /api/alerts*
// answers an anonymous caller with 401 in every handler (fail closed), and
// proxy.ts exempts only this page path from the sign-in redirect.
export default async function AlertsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  // P4-SECONDARY-ROUTES: "set an alert from a Replay bar" lands here with the
  // selected STOCK bar's symbol + close. The query is a trust boundary:
  // parseReplayDraft accepts only a symbol-shaped token and a positive price
  // under the API cap (anything else → null → the plain sample view). The
  // symbol is displayed, never resolved or fetched here (the registry module
  // stays out of this page's import tree — see below); the server
  // registry-checks it again when a signed-in user creates the alert.
  const draft = parseReplayDraft(await searchParams);
  let user = null;
  let sessionUnreadable = false;
  try {
    user = await getSessionUser();
  } catch {
    sessionUnreadable = true;
  }
  if (!user) {
    // The sample symbol is a constant (not input — no trust boundary here);
    // test/p4SecondaryRoutes.sourcePins.test.ts pins that the registry
    // resolves it. The registry module is deliberately NOT imported: it
    // pulls the seed dataset into this page's import tree and would
    // misclassify the page as seed-derived (test/provenance.test.ts).
    const sampleSymbol = "TCS";
    return (
      <div style={{ minHeight: '100vh', background: 'var(--bg-primary)', padding: '32px 24px', color: 'var(--text-primary)' }}>
        <div style={{ maxWidth: 760, margin: '0 auto' }}>
          <h1 style={{ fontFamily: 'var(--font-serif)', fontSize: 32, margin: '0 0 8px' }}>Price alerts</h1>
          <p style={{ fontSize: 14, color: 'var(--text-secondary)', margin: 0 }}>
            Server-checked alerts are saved to your account. Sign in to create one — the rules below are only a preview.
            {sessionUnreadable ? ' Your session could not be read, so nothing of yours is shown.' : ''}
          </p>
          <AlertsSamplePreview sampleSymbol={sampleSymbol} replayDraft={draft} />
        </div>
      </div>
    );
  }
  return (
    <div>
      <div style={{ padding: "8px 0 0" }}>
        <StatusBadge axis="readiness" state={{ kind: "VERIFIED" }} />
      </div>
      <AlertsClient draft={draft} />
    </div>
  );
}
