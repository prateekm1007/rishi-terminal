# Design-demo fixtures (quarantine)

Populated demonstration JSON lives only in this folder.

Production `app/` routes must never import these files, and API errors
must never fall back to these numbers. The live product renders `—` and
`UNAVAILABLE` when an observation is missing.
