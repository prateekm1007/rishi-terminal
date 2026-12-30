/**
 * The Full Audit button's count. Kept as a one-line constant so the shell
 * does not ship the 26-row audit table on every route; the table itself is
 * lazy-loaded with the drawer. test/v81.auditCount.test.ts asserts this equals
 * AUDIT_ITEMS.length (C30 — verbatim counts), so the two cannot drift.
 */
export const AUDIT_ITEM_COUNT = 26 as const;
