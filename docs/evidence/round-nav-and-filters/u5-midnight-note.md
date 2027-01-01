# U5 midnight-flip diagnosis (2027-01-01T01:45Z)

Same as #749: the 01:11Z CI failure was a stale merge ref computed against
#744-era main (Snapshot 2027-01-01) while the audit regenerates 2026-12-31
(EST-dated bot merges render 2026-12-31 in the `-- app` walk). Main is
2026-12-31 since #745 merged; this push refreshes the merge ref. No
PROVENANCE content changed by this PR.
