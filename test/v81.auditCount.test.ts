import { describe, it, expect } from "vitest";
import { AUDIT_ITEMS } from "../components/v81/auditItems";
import { AUDIT_ITEM_COUNT } from "../components/v81/auditCount";

describe("Full Audit count (C30 verbatim counts)", () => {
  it("the shell's button count equals the audit table's row count", () => {
    expect(AUDIT_ITEMS.length).toBe(AUDIT_ITEM_COUNT);
    expect(AUDIT_ITEMS.map((i) => i.n)).toEqual(Array.from({ length: AUDIT_ITEM_COUNT }, (_, i) => i + 1));
  });
});
