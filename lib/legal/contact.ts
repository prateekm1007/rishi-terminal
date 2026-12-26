/**
 * W4.2 (master brief PR-W4) — the ONE contact channel for the legal pages.
 *
 * The auditor's finding: `/terms` and `/privacy` both ended with \"contact
 * us\" and the site published no address, form or email anywhere, so the
 * instruction could not be followed. Publishing an invented address would
 * break Constitution C1 (never state what you have not verified), so the
 * address is configuration, and the pages say so honestly while it is unset.
 *
 * Set `NEXT_PUBLIC_CONTACT_EMAIL` in the deployment environment to publish
 * a real mailbox. (OWNER_ACTION: the founder supplies the address.)
 */
export const CONTACT_EMAIL: string | null = (() => {
  const raw = process.env.NEXT_PUBLIC_CONTACT_EMAIL;
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  // A minimal shape check — a malformed address publishes a broken link.
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed) ? trimmed : null;
})();

/** Copy for the legal pages — identical wording in both, one source. */
export const CONTACT_PENDING_COPY =
  'No public contact address has been published yet. When one is configured it will appear here, and until then no email should be sent to any address guessed from this site.';
