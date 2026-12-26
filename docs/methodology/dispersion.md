# Dispersion — the disagreement metric

**Definition.** For one stock, dispersion is the **population standard
deviation** of the valid Rishi verdicts:

```
σ = sqrt( (1/N) · Σ (score_i − mean)² ),  N = number of valid verdicts
```

A valid verdict is any non-empty score from the 20-scorer panel. A Rishi
who could not form a view (insufficient data) is **excluded**, never counted
as 0 — a Rishi with no view is not a Rishi who scored 0.

**Unit and range.** Score points on the 0-100 scale. `0` means unanimous.
The theoretical maximum for N = 20 is 50 (half the panel at 0, half at 100).

**Why population, not sample.** The panel is the entire population whose
disagreement is being described — there is no larger latent panel being
estimated. Dividing by N − 1 would silently claim a sampling context that
does not exist.

**Why empty when N < 2.** One number cannot disagree with itself. Reporting
σ = 0 for a single valid verdict would launder "we only heard one voice"
into "perfect agreement", so the metric is withheld instead.

**Relation to the tension spread.** The tension spread (max − min) answers
"how far apart are the extremes". Dispersion answers "how wide is the whole
panel" — every valid verdict contributes. A panel of 19 scores at 70 and one
at 10 has a spread of 60 but σ ≈ 13.1: two voices far apart does not make a
whole panel disagree.

**Interpretation (the panels use these bands).**
- `σ < 8` — broad agreement; the consensus number is the panel's number
- `8 ≤ σ < 18` — real disagreement; read the council, not just the number
- `σ ≥ 18` — the panel does not agree that this stock is one thing, so the
  consensus value carries little information

**Monotonicity.** For a fixed mean and N, σ never decreases as the panel
spreads out: a unanimous panel gives 0, widening the gap raises σ, and a
fully split panel (half at 0, half at 100) gives the maximum of 50.

**What this is not.** Dispersion describes how much the simulated panel
disagrees. It is not a prediction, a confidence score, or a recommendation,
and it says nothing about whether the underlying thesis is right.
