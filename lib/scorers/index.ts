import 'server-only';

// STATUS (audit 2026-12): this barrel has ZERO importers. `lib/scoring/` is
// the sole active scoring engine and it imports the individual modules
// directly (e.g. `@/lib/scorers/rishiScoreV2`, `.../verdictGuards`), as do
// the routes and tests. The barrel is also INCOMPLETE as a surface: it
// re-exports only the equity scorers, while the engine also consumes the
// crypto/commodity/bond/forex scorers under this directory. Kept (not
// deleted) because removal is a separate focused change per Rule 26; do
// not import it in new code.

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
export { scoreRaamdeo }      from './raamdeo';
export { scoreNemish }       from './nemish';
export { scoreBasant }       from './basant';
export { scorePhilipFisher } from './philipfisher';
export { scoreHowardMarks }  from './howardmarks';
export { scoreSethKlarman }  from './sethklarman';
export { scoreJohnTempleton } from './templeton';
export { scoreWalterSchloss } from './schloss';
export { scoreSoros }        from './soros';