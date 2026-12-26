import type { UniversalAsset } from "@/lib/types/asset";
import type { Bond } from "@/data/bonds";

// S0G-2: the canonical Bond (data/bonds) is the single source of truth;
// its numeric fields are number | null (unobserved seed rows).

export function adaptBond(bond: Bond): UniversalAsset {
  return {
    symbol:    bond.symbol,
    name:      bond.name,
    category:  "bond",
    // In bonds, we treat "price" in UI as YTM (yield)
    price:     bond.ytm,
    // P1 (auditor 2026-12-25): the hardcoded 0 fabricated a flat day for
    // every adapted bond — null is the honest "not disclosed" (Rule 16).
    change24h: bond.change24h ?? null,
    metadata: {
      // IMPORTANT: consensus engine expects these
      symbol:    bond.symbol,
      name:      bond.name,
      price:     bond.ytm,
      change24h: bond.change24h ?? null,

      issuer:       bond.issuer,
      type:         bond.type,
      country:      bond.country,
      maturityYears: bond.maturityYears,
      maturityDate: bond.maturityDate,
      coupon:       bond.coupon,
      couponRate:   bond.couponRate,
      ytm:          bond.ytm,
      marketPrice:  bond.price,
      duration:     bond.duration,
      riskRating:   bond.riskRating,
      rating:       bond.rating,
      spread:       bond.spread,
    },
  };
}
