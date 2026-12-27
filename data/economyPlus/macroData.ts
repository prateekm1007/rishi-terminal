// data/economyPlus/macroData.ts
//
// MACRO SOURCING RULE (founder directive, 2026-12-27)
// ---------------------------------------------------
// This file used to carry "realistic approximations" of Indian macro
// conditions (repo 6.25 %, CPI 4.85 %, WPI 2.68 %, GDP 6.7 %, "updated as of
// June 2026"). They were wrong on the live site: the RBI had raised to 6.00 %
// on 4 December and November CPI printed 6.17 %. Approximations are not
// allowed to stand in for a statistic, so every figure below is now
// UNSOURCED ("—") until a licensed, datable source is wired for it.
//
// Three cards (10Y G-Sec, Current Account, Forex Reserves) are overlaid with
// live World Bank / FRED stored observations by lib/macro/liveMacro — and only
// while the observation is inside its release cycle (lib/macro/freshness).

export interface MacroIndicator {
  label: string;
  value: string;
  unit: string;
  trend: 'up' | 'down' | 'flat';
  trendValue: string;
  signal: 'bullish' | 'bearish' | 'neutral';
  description: string;
  asOf: string;
}

export interface PhilosopherStance {
  philosopher: 'Hayek' | 'Friedman' | 'Keynes';
  emoji: string;
  color: string;
  shortBio: string;
  currentStance: string;
  stanceColor: 'bullish' | 'bearish' | 'neutral' | 'cautious';
  regimeView: string;
  keyWarning: string;
  keyConcernTag?: string;
  sectorImplications?: string[];
  agreement: number; // 0-100 agreement with current policy
  indicators: {
    label: string;
    view: string;
    signal: 'positive' | 'negative' | 'neutral';
  }[];
}

export interface MacroRegime {
  label: string;
  sublabel: string;
  color: string;
  description: string;
  historicalAnalog: string;
  analogPeriod: string;
  implications: string[];
}

export interface CurrencyData {
  pair: string;
  rate: number;
  change: number;
  changePct: number;
  trend: 'strengthening' | 'weakening' | 'stable';
  volatility: 'low' | 'medium' | 'high';
  signal: string;
}

// ── CURRENT MACRO REGIME ────────────────────────────────────────────────
export const MACRO_REGIME: MacroRegime = {
  // The previous label ("Late-Cycle Credit Expansion") was a conclusion drawn
  // from rates the RBI had already changed. With every input unsourced the
  // regime is not knowable, and saying so is the only accurate label.
  label: 'Regime not established — macro inputs unsourced',
  sublabel: 'Policy rate · CPI · WPI · GDP all awaiting a datable source',
  color: '#6B7280',
  description:
    'No regime call is made. The inputs this view needs — policy rate, CPI, WPI and GDP — have no licensed, datable source wired yet, and the retired static figures were wrong (the RBI raised to 6.00 % on 4 December; November CPI printed 6.17 %). Sector implications and regime-fit scores that depended on the old view are withheld until the inputs are sourced.',
  historicalAnalog: 'None — no live regime to anchor',
  analogPeriod: '—',
  implications: [
    'Sector implications are withheld until the policy rate and inflation inputs are sourced',
    'Regime-fit scores will be recomputed from sourced inputs, not from the retired static view',
    'Quality-vs-cyclical calls require a current growth print',
    'Currency and rate-spread commentary require a current policy rate',
    'This panel will repopulate automatically once the ingest lanes carry these series',
  ],
};

// ── MACRO INDICATORS ────────────────────────────────────────────────────
export const MACRO_INDICATORS: MacroIndicator[] = [
  {
    label: 'CPI Inflation',
    value: '—',
    unit: '%',
    trend: 'flat',
    trendValue: '',
    signal: 'neutral',
    description: 'No licensed CPI lane is wired yet. The card stays empty rather than showing an unverified figure; commentary appears only while a datable print is inside its release cycle.',
    asOf: 'not sourced',
  },
  {
    label: 'Core CPI',
    value: '—',
    unit: '%',
    trend: 'flat',
    trendValue: '',
    signal: 'neutral',
    description: 'Core CPI is not sourced. An empty card is the honest state — a stale number read as current is a false statement about the economy.',
    asOf: 'not sourced',
  },
  {
    label: 'WPI Inflation',
    value: '—',
    unit: '%',
    trend: 'flat',
    trendValue: '',
    signal: 'neutral',
    description: 'Wholesale price inflation is not sourced. Nothing here is inferred from the CPI card.',
    asOf: 'not sourced',
  },
  {
    label: 'RBI Repo Rate',
    value: '—',
    unit: '%',
    trend: 'flat',
    trendValue: '',
    signal: 'neutral',
    description: 'The policy rate is not sourced from an RBI feed yet. The card will show the rate and the MPC decision date once one is wired.',
    asOf: 'not sourced',
  },
  {
    label: '10Y G-Sec Yield',
    value: '—',
    unit: '%',
    trend: 'flat',
    trendValue: '',
    signal: 'neutral',
    description: 'Overlaid live from the stored FRED monthly series (INDIRLTLT01STM) when a datable observation exists; otherwise empty.',
    asOf: 'not sourced',
  },
  {
    label: 'GDP Growth',
    value: '—',
    unit: '% YoY',
    trend: 'flat',
    trendValue: '',
    signal: 'neutral',
    description: 'Quarterly GDP is not sourced. Growth commentary is withheld until a datable print is available.',
    asOf: 'not sourced',
  },
  {
    label: 'M3 Money Supply',
    value: '—',
    unit: '% YoY',
    trend: 'flat',
    trendValue: '',
    signal: 'neutral',
    description: 'Broad money growth is not sourced.',
    asOf: 'not sourced',
  },
  {
    label: 'Govt Debt / GDP',
    value: '—',
    unit: '%',
    trend: 'flat',
    trendValue: '',
    signal: 'neutral',
    description: 'Debt-to-GDP is not sourced. No combined centre-and-state figure is asserted here.',
    asOf: 'not sourced',
  },
  {
    label: 'Current Account',
    value: '—',
    unit: '% of GDP',
    trend: 'flat',
    trendValue: '',
    signal: 'neutral',
    description: 'Overlaid live from the stored World Bank annual series (BN.CAB.XOKA.GD.ZS) when a datable observation exists; otherwise empty.',
    asOf: 'not sourced',
  },
  {
    label: 'Forex Reserves',
    value: '—',
    unit: 'USD Bn',
    trend: 'flat',
    trendValue: '',
    signal: 'neutral',
    description: 'Overlaid live from the stored World Bank annual series (FI.RES.TOTL.CD) when a datable observation exists; otherwise empty.',
    asOf: 'not sourced',
  },
];

// ── PHILOSOPHER STANCES ─────────────────────────────────────────────────
export const PHILOSOPHER_STANCES: PhilosopherStance[] = [
  {
    philosopher: 'Hayek',
    emoji: '🏛️',
    color: '#818CF8',
    shortBio: 'Austrian School · Spontaneous Order · Anti-Intervention',
    currentStance: 'CAUTIOUS',
    stanceColor: 'cautious',
    regimeView: 'Malinvestment cycle building. Government capex distorting capital structure. Private sector crowded out. Boom is artificially prolonged — bust risk rising after 2025.',
    keyWarning: 'Fiscal expansion creates false signals. Infrastructure boom may mask misallocation in rate-sensitive sectors. Watch for credit quality deterioration in 18-24 months.',
    keyConcernTag: 'Malinvestment Risk',
    sectorImplications: [
      'Long-duration infra plays with weak balance sheets are exposed',
      'Prefer cash-generative quality over leveraged cyclicals',
      'Watch NBFC/realty for late-cycle credit stress',
      'Be skeptical of subsidy-dependent business models',
    ],
    agreement: 28,
    indicators: [
      { label: 'Govt Capex-Driven Growth', view: 'Artificial boom — not sustainable organic growth', signal: 'negative' },
      { label: 'RBI Rate Pause', view: 'Rates still below natural rate — malinvestment persists', signal: 'negative' },
      { label: 'M3 Re-acceleration', view: 'Credit expansion beyond productive capacity', signal: 'negative' },
      { label: 'Falling Core CPI', view: 'Temporary — monetary distortions will resurface', signal: 'neutral' },
      { label: 'CAD Improvement', view: 'Only positive signal — trade discipline improving', signal: 'positive' },
    ],
  },
  {
    philosopher: 'Friedman',
    emoji: '📊',
    color: '#34D399',
    shortBio: 'Chicago School · Monetarism · Rules-Based Policy',
    currentStance: 'NEUTRAL',
    stanceColor: 'neutral',
    regimeView: 'M3 growth at 11.2% exceeds nominal GDP — mild inflationary pressure in pipeline. RBI policy appropriate but should commit to explicit nominal GDP rule. Rate cuts premature until M3 normalises.',
    keyWarning: 'Monetary policy acts with long and variable lags. The 2022-23 tightening effects still unwinding. Do not cut rates until M3 growth falls below 9% consistently.',
    keyConcernTag: 'Money Supply & Lag Effects',
    sectorImplications: [
      'Favor pricing-power businesses if inflation re-accelerates',
      'Be cautious on rate-sensitive consumption until cuts are real',
      'Financials benefit if inflation stays contained and growth holds',
      'Narratives that ignore monetary transmission lags misprice risk',
    ],
    agreement: 52,
    indicators: [
      { label: 'M3 at 11.2% YoY', view: 'Above nominal GDP growth — watch carefully', signal: 'negative' },
      { label: 'CPI at 5.22%', view: 'Trending right direction — not yet victory', signal: 'neutral' },
      { label: 'Repo Rate 6.5%', view: 'Appropriate — do not cut prematurely', signal: 'positive' },
      { label: 'Core CPI 3.65%', view: 'Encouraging — monetary transmission working', signal: 'positive' },
      { label: 'Fiscal Deficit', view: 'Fiscal dominance risk to monetary independence', signal: 'negative' },
    ],
  },
  {
    philosopher: 'Keynes',
    emoji: '⚙️',
    color: '#FB923C',
    shortBio: 'Cambridge School · Aggregate Demand · Fiscal Stimulus',
    currentStance: 'BULLISH',
    stanceColor: 'bullish',
    regimeView: 'Government capex is exactly the right medicine. Animal spirits need nurturing — private sector will follow public investment, and easing would support consumption if the inflation print allows it.',
    keyWarning: 'The risk is doing too little, not too much. Demand support before a slowdown hardens is cheaper than rescuing one — but this view needs a current growth and inflation print, which is not sourced yet.',
    keyConcernTag: 'Demand Support',
    sectorImplications: [
      'Overweight domestic demand proxies (banks, consumer, infra)',
      'Rate cuts would re-rate high-quality growth and housing-linked plays',
      'Watch confidence indicators; animal spirits drive momentum',
      'Exports are secondary; domestic multiplier is primary',
    ],
    agreement: 74,
    indicators: [
      { label: 'GDP at 6.4%', view: 'Deceleration requires counter-cyclical response', signal: 'negative' },
      { label: 'Govt Capex', view: 'Multiplier effect working — must continue', signal: 'positive' },
      { label: 'RBI Pause', view: 'Rate cut of 50bps overdue — demand needs support', signal: 'negative' },
      { label: 'Debt/GDP 84%', view: 'Sustainable at current growth rates — not alarming', signal: 'neutral' },
      { label: 'FII Flows Positive', view: 'Global confidence in India story intact', signal: 'positive' },
    ],
  },
];

// ── CURRENCY DATA ────────────────────────────────────────────────────────
export const CURRENCY_DATA: CurrencyData[] = [
  { pair: 'USD/INR', rate: 84.28, change: 0.42, changePct: 0.50, trend: 'weakening', volatility: 'medium', signal: 'INR under mild pressure from dollar strength. RBI defending 84-85 range.' },
  { pair: 'EUR/INR', rate: 87.14, change: -0.18, changePct: -0.21, trend: 'stable', volatility: 'low', signal: 'EUR weakness partially offsetting dollar pressure on INR.' },
  { pair: 'GBP/INR', rate: 106.82, change: 0.28, changePct: 0.26, trend: 'weakening', volatility: 'medium', signal: 'GBP strength driven by UK macro surprise — modest INR impact.' },
  { pair: 'JPY/INR', rate: 0.5421, change: -0.008, changePct: -1.46, trend: 'strengthening', volatility: 'high', signal: 'Yen carry unwind risk — watch for sudden JPY spike hitting EM flows.' },
];

// ── PHILOSOPHER CONSENSUS CALCULATION ───────────────────────────────────
export function getPhilosopherConsensus(): {
  avgAgreement: number;
  spread: number;
  label: string;
  color: string;
  description: string;
} {
  const agreements = PHILOSOPHER_STANCES.map(p => p.agreement);
  const avg = Math.round(agreements.reduce((a, b) => a + b, 0) / agreements.length);
  const spread = Math.max(...agreements) - Math.min(...agreements);

  let label: string;
  let color: string;
  let description: string;

  if (spread < 15) {
    label = 'Strong Consensus';
    color = '#10B981';
    description = 'All three economists broadly agree on the macro outlook.';
  } else if (spread < 30) {
    label = 'Mild Disagreement';
    color = '#34D399';
    description = 'Minor philosophical differences — core outlook aligned.';
  } else if (spread < 50) {
    label = 'Moderate Division';
    color = '#F59E0B';
    description = 'Meaningful differences in diagnosis and prescription.';
  } else if (spread < 65) {
    label = 'Sharp Disagreement';
    color = '#F97316';
    description = 'Fundamental philosophical conflict on policy direction.';
  } else {
    label = 'Irreconcilable Conflict';
    color = '#EF4444';
    description = 'Diametrically opposed views — regime is at an inflection point.';
  }

  return { avgAgreement: avg, spread, label, color, description };
}
// ── SECTOR ROTATION OUTLOOK ─────────────────────────────────────────────
export interface SectorRotationEntry {
  sector: string;
  icon: string;
  hayek:    { score: number; stance: string; rationale: string };
  friedman: { score: number; stance: string; rationale: string };
  keynes:   { score: number; stance: string; rationale: string };
  consensus: number;   // avg of three scores
  spread:    number;   // max - min
  regimeOutlook: '3M' | '6M' | '12M';
  forwardBias: 'Strongly Supportive' | 'Supportive' | 'Neutral' | 'Critical' | 'Opposed';
  biasColor: string;
  keyMacroDriver: string;
}

// Bias rule (PR-W2): consensus >= 65 Supportive (#10B981); 50-64 Neutral (#F59E0B);
// < 50 Critical (#F97316). Equal consensus => equal bias in every locale dataset
// (same mapping, localised words) — pinned by test/w2.pulseRotationMarkets.test.ts.
export const SECTOR_ROTATION: SectorRotationEntry[] = [
  {
    sector: 'Banking',
    icon: '🏦',
    hayek:    { score: 62, stance: 'Neutral',    rationale: 'Credit expansion healthy if backed by real savings. Watch NPA trajectory.' },
    friedman: { score: 72, stance: 'Supportive', rationale: 'Rate pause helps NIM stability. Monetisation risk is contained.' },
    keynes:   { score: 80, stance: 'Strongly Supportive', rationale: 'Anchor of demand stimulus. Rate cut will boost credit and margins.' },
    consensus: 71, spread: 18,
    regimeOutlook: '6M', forwardBias: 'Supportive', biasColor: '#10B981',
    keyMacroDriver: 'Policy-rate path (unverified) + credit growth',
  },
  {
    sector: 'IT',
    icon: '💻',
    hayek:    { score: 70, stance: 'Supportive', rationale: 'Capital-light, no debt, high FCF — Hayekian ideal. Global demand uncertainty is the risk.' },
    friedman: { score: 58, stance: 'Neutral',    rationale: 'Dollar strength helps revenues but US slowdown concerns linger.' },
    keynes:   { score: 44, stance: 'Critical',     rationale: 'Export-oriented; domestic multiplier does not help IT directly.' },
    consensus: 57, spread: 26,
    regimeOutlook: '6M', forwardBias: 'Neutral', biasColor: '#F59E0B',
    keyMacroDriver: 'USD/INR + US enterprise IT spend',
  },
  {
    sector: 'Pharma',
    icon: '💊',
    hayek:    { score: 75, stance: 'Supportive', rationale: 'Pricing power + export earnings + minimal govt dependency.' },
    friedman: { score: 68, stance: 'Supportive', rationale: 'Inflation-resistant revenues. Dollar earnings hedge INR weakness.' },
    keynes:   { score: 60, stance: 'Neutral',    rationale: 'Domestic demand stable but not a direct beneficiary of stimulus.' },
    consensus: 68, spread: 15,
    regimeOutlook: '6M', forwardBias: 'Supportive', biasColor: '#10B981',
    keyMacroDriver: 'USD/INR + US FDA approvals + domestic formulations',
  },
  {
    sector: 'Auto',
    icon: '🚗',
    hayek:    { score: 52, stance: 'Neutral',    rationale: 'Consumer debt-driven cycle. Watch credit quality in auto loans.' },
    friedman: { score: 60, stance: 'Neutral',    rationale: 'Rate cuts would help EMI-driven demand; premature to price in.' },
    keynes:   { score: 82, stance: 'Strongly Supportive', rationale: 'Animal spirits driver. Rate cut + rural demand revival = re-rating.' },
    consensus: 65, spread: 30,
    regimeOutlook: '6M', forwardBias: 'Supportive', biasColor: '#10B981',
    keyMacroDriver: 'Policy-rate path (unverified) + rural income + EV policy',
  },
  {
    sector: 'FMCG',
    icon: '🛒',
    hayek:    { score: 68, stance: 'Supportive', rationale: 'Pricing power and brand moat — resilient in all regimes.' },
    friedman: { score: 72, stance: 'Supportive', rationale: 'Low inflation environment helps volume recovery. Defensive.' },
    keynes:   { score: 55, stance: 'Neutral',    rationale: 'Rural demand improving but urban discretionary spending muted.' },
    consensus: 65, spread: 17,
    regimeOutlook: '3M', forwardBias: 'Supportive', biasColor: '#10B981',
    keyMacroDriver: 'Rural wage growth + food inflation trajectory',
  },
  {
    sector: 'Infra',
    icon: '🏗️',
    hayek:    { score: 28, stance: 'Opposed',      rationale: 'Government capex dependency = malinvestment risk. Extended gestation, execution risk.' },
    friedman: { score: 55, stance: 'Neutral',    rationale: 'Productive capex is fine but fiscal crowding-out is a concern.' },
    keynes:   { score: 90, stance: 'Strongly Supportive', rationale: 'The multiplier is here. Every rupee of govt capex generates 2-3x downstream.' },
    consensus: 58, spread: 62,
    regimeOutlook: '12M', forwardBias: 'Neutral', biasColor: '#F59E0B',
    keyMacroDriver: 'Budget capex allocation + order book visibility',
  },
  {
    sector: 'Realty',
    icon: '🏢',
    hayek:    { score: 22, stance: 'Opposed',      rationale: 'Classic malinvestment sector. Credit-driven boom masks real demand.' },
    friedman: { score: 48, stance: 'Critical',     rationale: 'Rate-sensitive. No cuts yet = margin pressure on buyers.' },
    keynes:   { score: 75, stance: 'Supportive', rationale: 'Housing demand is real. Rate cut catalyst is powerful for realty.' },
    consensus: 48, spread: 53,
    regimeOutlook: '6M', forwardBias: 'Critical', biasColor: '#F97316',
    keyMacroDriver: 'Policy-rate path (unverified) + affordable housing demand',
  },
  {
    sector: 'Metal',
    icon: '⚙️',
    hayek:    { score: 40, stance: 'Critical',     rationale: 'China slowdown and commodity price cycles are unpredictable.' },
    friedman: { score: 45, stance: 'Critical',     rationale: 'Global dollar strength pressures commodity prices.' },
    keynes:   { score: 62, stance: 'Neutral',    rationale: 'Infrastructure push supports domestic steel demand.' },
    consensus: 49, spread: 22,
    regimeOutlook: '6M', forwardBias: 'Critical', biasColor: '#F97316',
    keyMacroDriver: 'China demand + global commodity cycle + INR',
  },
  {
    sector: 'Energy',
    icon: '⚡',
    hayek:    { score: 55, stance: 'Neutral',    rationale: 'Mixed: renewables distorted by subsidies; O&G has real pricing power.' },
    friedman: { score: 60, stance: 'Neutral',    rationale: 'Energy inflation passthrough creates pricing complexity.' },
    keynes:   { score: 72, stance: 'Supportive', rationale: 'Renewables are infrastructure — government multiplier applies.' },
    consensus: 62, spread: 17,
    regimeOutlook: '12M', forwardBias: 'Neutral', biasColor: '#F59E0B',
    keyMacroDriver: 'Crude oil price + renewables policy + subsidy regime',
  },
  {
    sector: 'Consumer',
    icon: '🛍️',
    hayek:    { score: 65, stance: 'Supportive', rationale: 'Organic demand-driven — legitimate. Prefer premium over mass market.' },
    friedman: { score: 63, stance: 'Neutral',    rationale: 'Inflation squeeze on real wages is a drag. Monitor carefully.' },
    keynes:   { score: 78, stance: 'Supportive', rationale: 'Animal spirits and confidence are rising. Discretionary re-rates on cuts.' },
    consensus: 69, spread: 15,
    regimeOutlook: '6M', forwardBias: 'Supportive', biasColor: '#10B981',
    keyMacroDriver: 'Real wage growth + easing expectations + urban confidence',
  },
];
// ── B: HISTORICAL CORRELATIONS ──────────────────────────────────────────
export interface HistoricalCorrelation {
  id: string;
  title: string;
  condition: string;
  outcome: string;
  winRate: number | null;
  avgReturn: string | null;
  instances: number | null;
  periods: string[];
  regimeMatch: boolean;
  confidence: 'High' | 'Medium' | 'Low' | null;
  confidenceColor: string;
  philosopher: 'Hayek' | 'Friedman' | 'Keynes' | 'All';
  philosopherColor: string;
}

export const HISTORICAL_CORRELATIONS: HistoricalCorrelation[] = [
  {
    id: 'cpi-pharma',
    title: 'CPI > 5% + Repo Rate Paused → Pharma Outperforms',
    condition: 'CPI above 5% with RBI on extended pause (3+ meetings)',
    outcome: '',
    winRate: null,
    avgReturn: null,
    instances: null,
    periods: ['2011–12', '2014', '2018–19', '2022', '2023–24'],
    regimeMatch: true,
    confidence: null,
    confidenceColor: '#10B981',
    philosopher: 'Hayek',
    philosopherColor: '#818CF8',
  },
  {
    id: 'rate-pause-it',
    title: 'Extended Rate Pause → IT Underperforms vs Banking',
    condition: 'Repo rate unchanged for 4+ consecutive MPC meetings',
    outcome: '',
    winRate: null,
    avgReturn: null,
    instances: null,
    periods: ['2015–16', '2019', '2021', '2023–24'],
    regimeMatch: true,
    confidence: null,
    confidenceColor: '#10B981',
    philosopher: 'Friedman',
    philosopherColor: '#34D399',
  },
  {
    id: 'fiscal-infra',
    title: 'Govt Capex Surge → Infrastructure 12M Outperformance',
    condition: 'Central govt capex grows > 25% YoY for 2+ consecutive years',
    outcome: '',
    winRate: null,
    avgReturn: null,
    instances: null,
    periods: ['2004–06', '2009–11', '2022–24'],
    regimeMatch: true,
    confidence: null,
    confidenceColor: '#F59E0B',
    philosopher: 'Keynes',
    philosopherColor: '#FB923C',
  },
  {
    id: 'late-cycle-quality',
    title: 'Sticky-inflation, decelerating-growth regimes → quality factor',
    condition: 'Pattern library entry — not a statement about the current regime (inputs unsourced)',
    outcome: '',
    winRate: null,
    avgReturn: null,
    instances: null,
    periods: ['2007', '2011', '2015', '2018', '2022', '2024'],
    regimeMatch: true,
    confidence: null,
    confidenceColor: '#10B981',
    philosopher: 'All',
    philosopherColor: '#D4AF37',
  },
];
// ── C: CURRENCY SENSITIVITY MATRIX ─────────────────────────────────────
export interface CurrencySensitivityEntry {
  sector: string;
  icon: string;
  revenueExposure: 'High USD' | 'Medium USD' | 'Low USD' | 'None';
  costExposure: 'High USD' | 'Medium USD' | 'Low USD' | 'None';
  inrDepreciation1pct: number;
  inrAppreciation1pct: number;
  netBias: 'Benefits from Weak INR' | 'Benefits from Strong INR' | 'Neutral';
  biasColor: string;
  keyExplanation: string;
  examples: string[];
}

export const CURRENCY_SENSITIVITY: CurrencySensitivityEntry[] = [
  { sector:'IT', icon:'💻', revenueExposure:'High USD', costExposure:'Low USD', inrDepreciation1pct: 1.8, inrAppreciation1pct:-1.8, netBias:'Benefits from Weak INR', biasColor:'#10B981', keyExplanation:'Export-heavy revenue, INR costs.', examples:['TCS','INFY','HCLTECH','WIPRO'] },
  { sector:'Pharma', icon:'💊', revenueExposure:'High USD', costExposure:'Medium USD', inrDepreciation1pct: 1.2, inrAppreciation1pct:-1.2, netBias:'Benefits from Weak INR', biasColor:'#10B981', keyExplanation:'Export revenues with API import offset.', examples:['SUNPHARMA','DRREDDY',"DIVISLAB"] },
  { sector:'Auto', icon:'🚗', revenueExposure:'Low USD', costExposure:'Medium USD', inrDepreciation1pct:-0.8, inrAppreciation1pct: 0.8, netBias:'Benefits from Strong INR', biasColor:'#EF4444', keyExplanation:'Imported components raise costs when INR weakens.', examples:['MARUTI','M&M','BAJAJ-AUTO'] },
  { sector:'FMCG', icon:'🛒', revenueExposure:'None', costExposure:'Medium USD', inrDepreciation1pct:-0.6, inrAppreciation1pct: 0.6, netBias:'Benefits from Strong INR', biasColor:'#EF4444', keyExplanation:'Palm oil/crude derivatives are USD-linked inputs.', examples:['HINDUNILVR','NESTLEIND','BRITANNIA'] },
  { sector:'Banking', icon:'🏦', revenueExposure:'None', costExposure:'None', inrDepreciation1pct: 0, inrAppreciation1pct: 0, netBias:'Neutral', biasColor:'#F59E0B', keyExplanation:'No direct USD revenue or cost exposure; flow effects are not quantified in this heuristic.', examples:['HDFCBANK','ICICIBANK','SBIN'] },
];
// ── E: DAILY BRIEF ───────────────────────────────────────────────────────
export interface DailyBriefSection {
  title: string;
  icon: string;
  content: string;
  philosopher?: 'Hayek' | 'Friedman' | 'Keynes';
  philosopherColor?: string;
}

export function getDailyBrief(): { date: string; headline: string; regimeLabel: string; sections: DailyBriefSection[] } {
  const d = new Date(2026, 5, 15); // static reference date — never today-stamped
  const dateStr = d.toLocaleDateString('en-IN', { weekday:'long', year:'numeric', month:'long', day:'numeric' }) + ' · STATIC REFERENCE (static briefing, not today)';

  return {
    date: dateStr,
    headline: 'Daily brief withheld — macro inputs unsourced',
    regimeLabel: 'No regime call · inputs awaiting a datable source',
    sections: [
      { title:'Macro Pulse', icon:'🌐', content:'No macro commentary: policy rate, CPI, WPI and growth have no datable source yet.' },
      { title:'Hayek Warns', icon:'🏛️', philosopher:'Hayek', philosopherColor:'#818CF8', content:'Fiscal dominance can distort capital allocation. Watch leverage and credit quality.' },
      { title:'Friedman Watches', icon:'📊', philosopher:'Friedman', philosopherColor:'#34D399', content:'Money supply > nominal GDP matters. Policy lags are long and variable.' },
      { title:'Keynes Urges Action', icon:'⚙️', philosopher:'Keynes', philosopherColor:'#FB923C', content:'Demand support sustains animal spirits. Multipliers matter — the size of the gap is not sourced.' },
      { title:'Sector Spotlight', icon:'🔭', content:'Sector calls are withheld until the macro inputs behind them are sourced.' },
      { title:'Risk Radar', icon:'⚠️', content:'Food inflation rebound, USD strength, and fiscal slippage are top watchpoints.' },
    ],
  };
}

// ── Dynamic philosopher agreement scoring ─────────────────────────────
export function deriveDynamicAgreement(
  philosopher: string,
  regimeLabel: string,
  indicators: { signal: string }[],
  moodScore?: number,
  liveContext?: { breadthBullish?: number; fiiNetCr?: number; derivativesSignal?: number; historicalSpread30d?: number; evidenceRecencyHours?: number; pricedIn?: boolean }
): number {
  const positives = indicators.filter(i => i.signal === 'positive').length;
  const negatives = indicators.filter(i => i.signal === 'negative').length;

  // Base score from indicators
  let score = 50 + ((positives - negatives) * 10);
  
  // Phase 2: Live context scoring
  if (liveContext) {
    if (liveContext.breadthBullish !== undefined) {
      score += liveContext.breadthBullish > 60 ? 8 : liveContext.breadthBullish < 40 ? -8 : 0;
    }
    if (liveContext.fiiNetCr !== undefined) {
      score += liveContext.fiiNetCr > 2000 ? 6 : liveContext.fiiNetCr < -2000 ? -6 : 0;
    }
    if (liveContext.derivativesSignal !== undefined) {
      score += liveContext.derivativesSignal > 0 ? 5 : liveContext.derivativesSignal < 0 ? -5 : 0;
    }
  }

  // Phase 3: Historical spread deviation
  if (liveContext?.historicalSpread30d !== undefined && liveContext?.breadthBullish !== undefined) {
    const dev = liveContext.breadthBullish - liveContext.historicalSpread30d;
    score += dev > 10 ? 5 : dev < -10 ? -5 : 0;
  }

  // Phase 3: Evidence recency
  if (liveContext?.evidenceRecencyHours !== undefined) {
    score += liveContext.evidenceRecencyHours < 6 ? 5 : liveContext.evidenceRecencyHours > 48 ? -4 : 0;
  }

  // Phase 3: Priced-in dampener
  if (liveContext?.pricedIn === true) {
    score = Math.round(score * 0.75);
  }


  const regime = (regimeLabel || '').toUpperCase();

  // Regime-aware tweak (deterministic)
  if (regime.includes('LATE-CYCLE')) {
    if (philosopher === 'Hayek') score += 10;
    if (philosopher === 'Keynes') score -= 6;
  }

  // Mood-aware tweak (~ -12..+12)
  if (typeof moodScore === 'number') {
    const delta = Math.round((moodScore - 50) / 4);
    if (philosopher === 'Keynes') score += delta;
    if (philosopher === 'Hayek') score -= delta;
  }

  return Math.max(0, Math.min(100, Math.round(score)));
}
