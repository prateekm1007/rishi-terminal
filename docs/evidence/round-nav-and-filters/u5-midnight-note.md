# U5 midnight-flip diagnosis (2027-01-01T01:45Z)

Same as #749: the 01:11Z CI failure was a stale merge ref computed against
#744-era main (Snapshot 2027-01-01) while the audit regenerates 2026-12-31
(EST-dated bot merges render 2026-12-31 in the `-- app` walk). Main is
2026-12-31 since #745 merged; this push refreshes the merge ref. No
PROVENANCE content changed by this PR.

## Re-verification note (02:57Z)

Main realigned to Snapshot 2027-01-01 via the #739 merge; this branch's
committed file matches the common base. This push refreshes the merge ref
against current main so CI compares like with like.
