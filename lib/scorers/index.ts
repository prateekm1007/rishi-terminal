import 'server-only';

/**
 * SUPERSEDED BARREL — audit 2026-12 (Commit 4, dead-code triage).
 *
 * lib/scoring/ is the ONE active scoring engine (remediation T10): its
 * index imports the individual scorers directly (engine.ts /
 * orchestrator.ts build the consensus), plus the crypto/commodity/bond/
 * forex scorer families under ./crypto, ./commodity, ./bond, ./forex
 * which are imported by lib/consensus/universalConsensus.ts. Nothing
 * imports THIS barrel: `node scripts/deadCodeInventory.mjs` lists
 * lib/scorers/index.ts at zero importers, and a repo-wide grep confirms
 * no `from '.../scorers'` specifier resolves here (only per-scorer
 * imports like '../scorers/crypto/bitcoin').
 *
 * Per the audit direction this file is DOCUMENTED, not deleted: removal
 * is deferred to a separate dead-code PR (Rule 26 focused deletions) so
 * this commit stays reviewable. If you reached this file looking for
 * the score API, use lib/scoring (getStockScore / resolveStockMetrics).
 *
 * The re-exports themselves are kept verbatim below so any historical
 * git archaeology still resolves.
 */

export { scoreJhunjhunwala } from './jhunjhunwala';
export { scoreDamani }       from './damani';
export { scoreBuffett }      from './buffett';
export { scoreGraham }       from './graham';
export { scoreLynch }        from './lynch';
export { scoreKacholia }     from './kacholia';
export { scoreKedia }        from './kedia';
export { scoreMunger }       from './munger';
export { scoreGreenblatt }   from './greenblatt';
export { scorePabrai }       from './pabrai';
export { scorePorinju }      from './porinju';
export { scoreRaamdeo }     from './raamdeo';
export { scoreNemish }       from './nemish';
export { scoreBasant }       from './basant';
export { scorePhilipFisher } from './philipfisher';
export { scoreHowardMarks }  from './howardmarks';
export { scoreSethKlarman }  from './sethklarman';
export { scoreJohnTempleton } from './templeton';
export { scoreWalterSchloss } from './schloss';
export { scoreSoros }        from './soros';
