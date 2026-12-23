import 'server-only';

import type { UniversalAsset } from '../types/asset';
import type { RishiScore } from './types';
import { weightedAverage } from './weights';
import type { CryptoAsset } from '../../data/crypto';
import type { CommodityData } from '../../data/markets';

// Import crypto scorers
import { scoreBitcoinMaximalist } from '../scoring/scorers/crypto/bitcoin';
import { scoreMichaelSaylor } from '../scoring/scorers/crypto/michaelsaylor';
import { scoreEthereumProtocol } from '../scoring/scorers/crypto/ethereum';
import { scoreDeFiYieldFarmer } from '../scoring/scorers/crypto/defi';
import { scoreSatoshiBodhi } from '../scoring/scorers/crypto/satoshibodhi';

// Import commodity scorers
import { scoreGoldRishi } from '../scoring/scorers/commodity/gold';
import { scoreSilverRishi } from '../scoring/scorers/commodity/silver';
import { scoreCrudeRishi } from '../scoring/scorers/commodity/crude';
import { scoreJimRogers } from '../scoring/scorers/commodity/jimrogers';
import { scoreDanielYergin } from '../scoring/scorers/commodity/danielyergin';
import { scoreRickRule } from '../scoring/scorers/commodity/rickrule';

// Import forex scorers
import { scoreGeorgeSoros } from '../scoring/scorers/forex/soros';
import { scoreRayDalio } from '../scoring/scorers/forex/dalio';
import { scoreDruckenmiller } from '../scoring/scorers/forex/druckenmiller';
import { scorePaulTudorJones } from '../scoring/scorers/forex/paultudjones';

// Import bond scorers
import { scoreBuffettBond } from '../scoring/scorers/bond/buffett';
import { scoreDalioBond } from '../scoring/scorers/bond/dalio';
import { scoreGrahamBond } from '../scoring/scorers/bond/graham';
import { scoreLynchBond } from '../scoring/scorers/bond/lynch';
import { scoreMarksBond } from '../scoring/scorers/bond/marks';

export interface UniversalConsensusResult {
  asset: UniversalAsset;
  scores: RishiScore[];
  /** null = insufficient valid scorer results (T11) — display "—", sort last. */
  consensus: number | null;
  category: string;
  tension: string;
  tensionSpread: number;
  weightedBy: string;
  topBull?: RishiScore;
  topBear?: RishiScore;
}

function categorize(score: number): string {
  if (score >= 85) return "Legendary Opportunity";
  if (score >= 75) return "High Conviction";
  if (score >= 65) return "Strong Signal";
  if (score >= 55) return "Moderate Opportunity";
  if (score >= 45) return "Neutral Zone";
  if (score >= 35) return "Caution Advised";
  return "Low Conviction";
}

function analyzeTension(scores: RishiScore[]): { label: string; spread: number } {
  const vals = scores.map(s => s.score).filter((v): v is number => v !== null && Number.isFinite(v));
  if (vals.length < 2) return { label: "Insufficient Data", spread: 0 };
  const spread = Math.max(...vals) - Math.min(...vals);
  
  let label: string;
  if (spread < 15) label = "Strong Consensus";
  else if (spread < 30) label = "Moderate Divergence";
  else if (spread < 50) label = "Philosophical Tension";
  else label = "Deep Conflict";
  
  return { label, spread };
}


export function buildUniversalConsensus(asset: UniversalAsset): UniversalConsensusResult {
  let scores: RishiScore[] = [];

  // Guard: only score if metadata exists and is properly typed
  if (!asset.metadata) {
    return {
      asset,
      scores: [],
      consensus: 50,
      category: "Analysis in progress",
      tension: "Awaiting data",
      tensionSpread: 0,
      weightedBy: "Universal Rishi System v1.0",
    };
  }

  switch (asset.category) {
    case 'crypto': {
      const crypto = asset.metadata as CryptoAsset;
      // Guard: ensure crypto has all required fields
      if (crypto.symbol && typeof crypto.price === 'number' && typeof crypto.change24h === 'number') {
        scores = runCryptoScorers(crypto);
      }
      break;
    }
    case 'commodity': {
      const commodity = asset.metadata as CommodityData;
      if (commodity.symbol && typeof commodity.price === 'number') {
        scores = runCommodityScorers(commodity);
      }
      break;
    }
    case 'forex': {
      const forex = asset.metadata as CommodityData;
      if (forex.symbol && typeof forex.price === 'number') {
        scores = runForexScorers(forex);
      }
      break;
    }
    case 'bond': {
      const bond = asset.metadata as CommodityData;
      if (bond.symbol && typeof bond.price === 'number') {
        scores = runBondScorers(bond);
      }
      break;
    }
    case 'stock':
      // Stock scoring handled elsewhere
      break;
  }

  const consensus = scores.length > 0 ? weightedAverage(scores) : 50;
  const { label: tension, spread: tensionSpread } = analyzeTension(scores);

  return {
    asset,
    scores,
    consensus,
    category: consensus === null ? "Insufficient Data" : categorize(consensus),
    tension,
    tensionSpread,
    weightedBy: "Universal Rishi System v1.0",
    topBull: scores[0],
    topBear: scores[scores.length - 1],
  };
}

function runCryptoScorers(crypto: CryptoAsset): RishiScore[] {
  try {
    const scorers = [
      () => scoreBitcoinMaximalist(crypto),
      () => scoreMichaelSaylor(crypto),
      () => scoreEthereumProtocol(crypto),
      () => scoreDeFiYieldFarmer(crypto),
      () => scoreSatoshiBodhi(crypto),
    ];

    return scorers
      .map(fn => {
        try {
          return fn();
        } catch (e) {
          console.error('Scorer error:', e);
          return null;
        }
      })
      .filter((s): s is RishiScore => s !== null)
      .sort((a, b) => (b.score ?? -Infinity) - (a.score ?? -Infinity));
  } catch (e) {
    console.error('Crypto scorers failed:', e);
    return [];
  }
}

function runCommodityScorers(commodity: CommodityData): RishiScore[] {
  try {
    const scorers = [
      () => scoreGoldRishi(commodity),
      () => scoreSilverRishi(commodity),
      () => scoreCrudeRishi(commodity),
      () => scoreJimRogers(commodity),
      () => scoreDanielYergin(commodity),
      () => scoreRickRule(commodity),
    ];

    return scorers
      .map(fn => {
        try {
          return fn();
        } catch (e) {
          console.error('Scorer error:', e);
          return null;
        }
      })
      .filter((s): s is RishiScore => s !== null)
      .sort((a, b) => (b.score ?? -Infinity) - (a.score ?? -Infinity));
  } catch (e) {
    console.error('Commodity scorers failed:', e);
    return [];
  }
}

function runForexScorers(forex: CommodityData): RishiScore[] {
  try {
    const scorers = [
      () => scoreGeorgeSoros(forex),
      () => scoreRayDalio(forex),
      () => scoreDruckenmiller(forex),
      () => scorePaulTudorJones(forex),
    ];

    return scorers
      .map(fn => {
        try {
          return fn();
        } catch (e) {
          console.error('Scorer error:', e);
          return null;
        }
      })
      .filter((s): s is RishiScore => s !== null)
      .sort((a, b) => (b.score ?? -Infinity) - (a.score ?? -Infinity));
  } catch (e) {
    console.error('Forex scorers failed:', e);
    return [];
  }



}


function runBondScorers(bond: any): RishiScore[] {
  try {
    const scorers = [
      () => scoreBuffettBond(bond),
      () => scoreDalioBond(bond),
      () => scoreGrahamBond(bond),
      () => scoreLynchBond(bond),
      () => scoreMarksBond(bond),
    ];

    return scorers
      .map(fn => {
        try {
          return fn();
        } catch (e) {
          console.error('Bond scorer error:', e);
          return null;
        }
      })
      .filter((s): s is RishiScore => s !== null)
      .sort((a, b) => (b.score ?? -Infinity) - (a.score ?? -Infinity));
  } catch (e) {
    console.error('Bond scorers failed:', e);
    return [];
  }
}
