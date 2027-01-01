# U5 midnight-flip diagnosis (2027-01-01T01:45Z)

The 01:11Z CI failure was NOT a content drift: the merge ref for this PR was
computed against the #744-era main (whose PROVENANCE carried Snapshot
2027-01-01 from a post-midnight regen), while the audit on that ref regenerates
2026-12-31 — the bot merge commits are EST-dated, so `git log -1 --format=%cs --
app` renders 2026-12-31 on every ref whose newest app/ commit is a bot merge.
Main realigned to 2026-12-31 when #745 merged; this push refreshes the merge
ref so CI compares against current main. No PROVENANCE content changed by
this PR (rows identical; verified by the regen on the merge ref).

## Re-verification note (02:57Z)

Main realigned to Snapshot 2027-01-01 via the #739 merge; this branch's
committed file matches the common base. This push refreshes the merge ref
against current main so CI compares like with like.
