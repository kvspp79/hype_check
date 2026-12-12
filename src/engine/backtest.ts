/**
 * Core deterministic backtest simulator.
 * Strictly no look-ahead: signals use closes up to t-1; trades execute at close t.
 * Supports:
 * - Editable basis-point turnover cost model (default 5 bps)
 * - Cash yield toggle: 0% baseline OR 3-month Treasury-bill proxy (BIL)
 * - Tax-drag sensitivity estimates (short-term vs long-term realized capital gains)
 */

import {
  AssetSymbol,
  CashYieldMode,
  ENGINE_DEFAULTS,
  PERIODS,
  PeriodId,
  PriceDataset,
  PriceRow,
  SUPPORTED_ASSETS,
  TaxConfig,
  findDateRangeIndices,
  getDailyCashReturn,
} from './data.ts';
import { EquityPoint, StrategyMetrics, VerdictResult, computeMetrics, computeVerdict } from './metrics.ts';
import {
  StrategyRule,
  WeightMap,
  computeTargetWeightsForClose,
  describeRulePlainEnglish,
  normalizeRule,
  shortRuleLabel,
  zeroWeights,
} from './rules.ts';
import { StressTestResult, runStartDateStressTest } from './stress.ts';

export interface TaxDragSummary {
  enabled: boolean;
  shortTermRate: number;
  longTermRate: number;
  afterTaxEndingValue: number;
  afterTaxCagr: number;
  annualTaxDragCagr: number; // preTaxCagr - afterTaxCagr
  totalTaxesPaid: number; // dollars on $100 start
  shortTermTaxPaid: number;
  longTermTaxPaid: number;
}

export interface SensitivityCell {
  costBps: number;
  preTaxCagr: number;
  moderateAfterTaxCagr: number;
  highBracketAfterTaxCagr: number;
  endingPreTax: number;
  endingModerateAfterTax: number;
}

export interface StrategySimulationResult {
  id: string;
  label: string;
  equityCurve: EquityPoint[];
  metrics: StrategyMetrics;
  totalTurnover: number;
  taxSummary: TaxDragSummary;
}

export interface BacktestOptions {
  period?: PeriodId;
  startDate?: string;
  endDate?: string;
  costBps?: number;
  cashYieldMode?: CashYieldMode;
  taxConfig?: TaxConfig;
}

export interface FullBacktestReport {
  rule: StrategyRule;
  ruleDescription: string;
  periodId: PeriodId;
  periodLabel: string;
  startDate: string;
  endDate: string;
  costBps: number;
  cashAnnualRate: number;
  cashYieldMode: CashYieldMode;
  taxConfig: TaxConfig;
  isSyntheticData: boolean;
  strategy: StrategySimulationResult;
  baselines: {
    spy: StrategySimulationResult;
    equalWeight: StrategySimulationResult;
    sixtyForty: StrategySimulationResult;
  };
  stressTest: StressTestResult;
  verdict: VerdictResult;
  sensitivityGrid: SensitivityCell[];
}

interface TaxLot {
  units: number;
  costBasisPerUnit: number;
  acquiredDayIdx: number;
}

const DEFAULT_TAX_CONFIG: TaxConfig = {
  enabled: false,
  shortTermRate: 0.24,
  longTermRate: 0.15,
};

/**
 * Simulate a single strategy rule on rows[startIdx .. endIdx] (with full rows available for prior SMA lookback).
 * Tracks both pre-tax equity and FIFO lot-based after-tax equity (short-term < 252 trading days vs long-term >= 252).
 */
export function simulateRuleOnRange(
  rows: PriceRow[],
  rule: StrategyRule,
  startIdx: number,
  endIdx: number,
  costBps: number,
  id = 'strategy',
  label?: string,
  cashYieldMode: CashYieldMode = 'zero',
  taxConfig: TaxConfig = DEFAULT_TAX_CONFIG,
): StrategySimulationResult {
  const costRate = Math.max(0, costBps) / 10000;
  let equity = 100;
  let trades = 0;
  let totalTurnover = 0;

  let weights: WeightMap =
    computeTargetWeightsForClose(rows, rule, startIdx, true) ?? zeroWeights();

  const equityCurve: EquityPoint[] = [{ date: rows[startIdx].date, value: equity }];

  // Parallel after-tax FIFO lot tracker (illustrative estimate)
  let afterTaxCash = 100;
  const lots: Record<AssetSymbol, TaxLot[]> = {
    SPY: [],
    QQQ: [],
    AGG: [],
    GLD: [],
    EFA: [],
    VNQ: [],
  };
  let lossCarryforward = 0;
  let shortTermTaxPaid = 0;
  let longTermTaxPaid = 0;

  // Initialize after-tax lots at startIdx
  for (const sym of SUPPORTED_ASSETS) {
    const w = weights[sym];
    if (w > 0) {
      const dollars = 100 * w;
      const p0 = rows[startIdx].prices[sym];
      lots[sym].push({ units: dollars / p0, costBasisPerUnit: p0, acquiredDayIdx: startIdx });
      afterTaxCash -= dollars;
    }
  }
  const afterTaxCurve: EquityPoint[] = [{ date: rows[startIdx].date, value: 100 }];

  const getAfterTaxEquity = (idx: number): number => {
    let val = afterTaxCash;
    for (const sym of SUPPORTED_ASSETS) {
      const p = rows[idx].prices[sym];
      for (const lot of lots[sym]) {
        val += lot.units * p;
      }
    }
    return val;
  };

  for (let i = startIdx + 1; i <= endIdx; i++) {
    const prevPrices = rows[i - 1].prices;
    const currPrices = rows[i].prices;
    const dailyCashRet = getDailyCashReturn(rows[i].date, cashYieldMode);

    // 1. Pre-tax portfolio evolves from close(i-1) to close(i)
    let investedSum = 0;
    const newDollarWeights = zeroWeights();
    let portfolioReturn = 0;

    for (const sym of SUPPORTED_ASSETS) {
      const w = weights[sym];
      if (w > 0) {
        const assetRet = currPrices[sym] / prevPrices[sym] - 1;
        portfolioReturn += w * assetRet;
        newDollarWeights[sym] = w * (1 + assetRet);
        investedSum += w;
      }
    }

    const cashWeight = Math.max(0, 1 - investedSum);
    portfolioReturn += cashWeight * dailyCashRet;

    const grossMultiplier = 1 + portfolioReturn;
    equity *= grossMultiplier;

    const driftedWeights = zeroWeights();
    if (grossMultiplier > 0) {
      for (const sym of SUPPORTED_ASSETS) {
        driftedWeights[sym] = newDollarWeights[sym] / grossMultiplier;
      }
    }

    // After-tax cash earns daily cash return (and interest is taxed at short-term/ordinary rate when enabled)
    if (afterTaxCash > 0 && dailyCashRet > 0) {
      const grossInterest = afterTaxCash * dailyCashRet;
      const taxOnInterest = taxConfig.enabled ? grossInterest * taxConfig.shortTermRate : 0;
      shortTermTaxPaid += taxOnInterest;
      afterTaxCash += grossInterest - taxOnInterest;
    }

    // 2. Check target weights for close(i) using ONLY data up to close(i-1)
    const targetWeights = computeTargetWeightsForClose(rows, rule, i, false);
    if (targetWeights !== null) {
      let turnover = 0;
      for (const sym of SUPPORTED_ASSETS) {
        turnover += Math.abs(targetWeights[sym] - driftedWeights[sym]);
      }

      if (turnover > 1e-6) {
        const costFraction = turnover * costRate;
        equity *= Math.max(0, 1 - costFraction);
        trades += 1;
        totalTurnover += turnover;
        weights = targetWeights;

        // Rebalance after-tax portfolio via FIFO lots
        const preTradeAtEq = getAfterTaxEquity(i);
        const postCostAtEq = preTradeAtEq * Math.max(0, 1 - costFraction);
        const tradeCostDollars = preTradeAtEq - postCostAtEq;
        afterTaxCash -= tradeCostDollars;

        // First execute sells
        for (const sym of SUPPORTED_ASSETS) {
          const price = currPrices[sym];
          const currentUnits = lots[sym].reduce((acc, l) => acc + l.units, 0);
          const currentDollars = currentUnits * price;
          const desiredDollars = postCostAtEq * targetWeights[sym];
          const delta = desiredDollars - currentDollars;

          if (delta < -1e-6) {
            let unitsToSell = Math.min(currentUnits, Math.abs(delta) / price);
            afterTaxCash += unitsToSell * price;

            while (unitsToSell > 1e-9 && lots[sym].length > 0) {
              const lot = lots[sym][0];
              const sold = Math.min(lot.units, unitsToSell);
              const gain = sold * (price - lot.costBasisPerUnit);
              const isLongTerm = i - lot.acquiredDayIdx >= ENGINE_DEFAULTS.tradingDaysPerYear;

              if (taxConfig.enabled) {
                if (gain < 0) {
                  lossCarryforward += Math.abs(gain);
                } else if (gain > 0) {
                  const offset = Math.min(gain, lossCarryforward);
                  lossCarryforward -= offset;
                  const taxableGain = gain - offset;
                  const rate = isLongTerm ? taxConfig.longTermRate : taxConfig.shortTermRate;
                  const tax = taxableGain * rate;
                  afterTaxCash -= tax;
                  if (isLongTerm) longTermTaxPaid += tax;
                  else shortTermTaxPaid += tax;
                }
              }

              lot.units -= sold;
              unitsToSell -= sold;
              if (lot.units <= 1e-9) {
                lots[sym].shift();
              }
            }
          }
        }

        // Then execute buys
        const refreshedAtEq = Math.max(0, getAfterTaxEquity(i));
        for (const sym of SUPPORTED_ASSETS) {
          const price = currPrices[sym];
          const currentUnits = lots[sym].reduce((acc, l) => acc + l.units, 0);
          const desiredDollars = refreshedAtEq * targetWeights[sym];
          const buyDollars = desiredDollars - currentUnits * price;
          if (buyDollars > 1e-6) {
            const actualBuy = Math.min(buyDollars, Math.max(0, afterTaxCash));
            if (actualBuy > 1e-6) {
              lots[sym].push({
                units: actualBuy / price,
                costBasisPerUnit: price,
                acquiredDayIdx: i,
              });
              afterTaxCash -= actualBuy;
            }
          }
        }
      } else {
        weights = driftedWeights;
      }
    } else {
      weights = driftedWeights;
    }

    equityCurve.push({ date: rows[i].date, value: equity });
    afterTaxCurve.push({ date: rows[i].date, value: Math.max(0, getAfterTaxEquity(i)) });
  }

  const metrics = computeMetrics(equityCurve, trades);
  const afterTaxMetrics = computeMetrics(afterTaxCurve, trades);
  const totalTaxesPaid = shortTermTaxPaid + longTermTaxPaid;

  return {
    id,
    label: label ?? shortRuleLabel(rule),
    equityCurve,
    metrics,
    totalTurnover,
    taxSummary: {
      enabled: taxConfig.enabled,
      shortTermRate: taxConfig.shortTermRate,
      longTermRate: taxConfig.longTermRate,
      afterTaxEndingValue: taxConfig.enabled ? afterTaxMetrics.endingValue : metrics.endingValue,
      afterTaxCagr: taxConfig.enabled ? afterTaxMetrics.cagr : metrics.cagr,
      annualTaxDragCagr: taxConfig.enabled ? Math.max(0, metrics.cagr - afterTaxMetrics.cagr) : 0,
      totalTaxesPaid: taxConfig.enabled ? totalTaxesPaid : 0,
      shortTermTaxPaid: taxConfig.enabled ? shortTermTaxPaid : 0,
      longTermTaxPaid: taxConfig.enabled ? longTermTaxPaid : 0,
    },
  };
}

/**
 * Simulate a buy-and-hold portfolio with fixed initial weights (no subsequent rebalancing, 0 trades).
 */
export function simulateBuyAndHoldOnRange(
  rows: PriceRow[],
  initialWeights: WeightMap,
  startIdx: number,
  endIdx: number,
  id: string,
  label: string,
  taxConfig: TaxConfig = DEFAULT_TAX_CONFIG,
): StrategySimulationResult {
  let equity = 100;
  let weights: WeightMap = { ...initialWeights };
  const equityCurve: EquityPoint[] = [{ date: rows[startIdx].date, value: equity }];

  for (let i = startIdx + 1; i <= endIdx; i++) {
    const prevPrices = rows[i - 1].prices;
    const currPrices = rows[i].prices;
    let portfolioReturn = 0;
    const grown = zeroWeights();

    for (const sym of SUPPORTED_ASSETS) {
      const w = weights[sym];
      if (w > 0) {
        const r = currPrices[sym] / prevPrices[sym] - 1;
        portfolioReturn += w * r;
        grown[sym] = w * (1 + r);
      }
    }

    const mult = 1 + portfolioReturn;
    equity *= mult;
    if (mult > 0) {
      const nextW = zeroWeights();
      for (const sym of SUPPORTED_ASSETS) {
        nextW[sym] = grown[sym] / mult;
      }
      weights = nextW;
    }

    equityCurve.push({ date: rows[i].date, value: equity });
  }

  const metrics = computeMetrics(equityCurve, 0);
  // Buy-and-hold realizes 0 capital gains during the holding period
  return {
    id,
    label,
    equityCurve,
    metrics,
    totalTurnover: 0,
    taxSummary: {
      enabled: taxConfig.enabled,
      shortTermRate: taxConfig.shortTermRate,
      longTermRate: taxConfig.longTermRate,
      afterTaxEndingValue: metrics.endingValue,
      afterTaxCagr: metrics.cagr,
      annualTaxDragCagr: 0,
      totalTaxesPaid: 0,
      shortTermTaxPaid: 0,
      longTermTaxPaid: 0,
    },
  };
}

export function buildEqualWeightMap(assets: AssetSymbol[]): WeightMap {
  const w = zeroWeights();
  const list = assets.length > 0 ? assets : (['SPY'] as AssetSymbol[]);
  const eq = 1 / list.length;
  for (const sym of list) {
    w[sym] = eq;
  }
  return w;
}

export function buildSpyWeights(): WeightMap {
  const w = zeroWeights();
  w.SPY = 1;
  return w;
}

export function buildSixtyFortyRule(): StrategyRule {
  return {
    ruleType: 'fixed_mix',
    assets: ['SPY', 'AGG'],
    params: { weights: { SPY: 0.6, AGG: 0.4 } },
  };
}

/**
 * Run a complete deterministic backtest report: strategy vs 3 baselines + start-date stress test + sensitivity grid + verdict.
 */
export function runBacktest(
  dataset: PriceDataset,
  rawRule: { ruleType: StrategyRule['ruleType']; assets: string[]; params?: StrategyRule['params'] },
  options: BacktestOptions = {},
): FullBacktestReport {
  const rule = normalizeRule(rawRule);
  const periodId: PeriodId = options.period ?? ENGINE_DEFAULTS.defaultPeriod;
  const periodCfg = PERIODS[periodId];
  const startDate = options.startDate ?? periodCfg.start;
  const endDate = options.endDate ?? periodCfg.end;
  const costBps = Number.isFinite(options.costBps)
    ? Math.max(0, Math.min(200, Number(options.costBps)))
    : ENGINE_DEFAULTS.defaultCostBps;
  const cashYieldMode: CashYieldMode = options.cashYieldMode ?? ENGINE_DEFAULTS.defaultCashYieldMode;
  const taxConfig: TaxConfig = options.taxConfig ?? DEFAULT_TAX_CONFIG;

  const { startIdx, endIdx } = findDateRangeIndices(dataset.rows, startDate, endDate);

  const strategy = simulateRuleOnRange(
    dataset.rows,
    rule,
    startIdx,
    endIdx,
    costBps,
    'strategy',
    undefined,
    cashYieldMode,
    taxConfig,
  );
  const spy = simulateBuyAndHoldOnRange(
    dataset.rows,
    buildSpyWeights(),
    startIdx,
    endIdx,
    'spy_bh',
    'SPY Buy & Hold',
    taxConfig,
  );
  const eqLabel =
    rule.assets.length === 1
      ? `${rule.assets[0]} Buy & Hold`
      : `Equal-Weight B&H (${rule.assets.join('/')})`;
  const equalWeight = simulateBuyAndHoldOnRange(
    dataset.rows,
    buildEqualWeightMap(rule.assets),
    startIdx,
    endIdx,
    'eq_bh',
    eqLabel,
    taxConfig,
  );
  const sixtyForty = simulateRuleOnRange(
    dataset.rows,
    buildSixtyFortyRule(),
    startIdx,
    endIdx,
    costBps,
    'sixty_forty',
    '60/40 SPY/AGG',
    cashYieldMode,
    taxConfig,
  );

  const stressTest = runStartDateStressTest(
    dataset.rows,
    rule,
    startIdx,
    endIdx,
    costBps,
    ENGINE_DEFAULTS.stressWindowYears,
    cashYieldMode,
  );

  const verdict = computeVerdict(
    strategy.metrics,
    {
      spy: spy.metrics,
      equalWeight: equalWeight.metrics,
      sixtyForty: sixtyForty.metrics,
    },
    stressTest.vsSpy.winRate,
  );

  // Transaction-cost & tax-drag sensitivity matrix across standard cost tiers
  const sensitivityBps = [0, 5, 15, 25];
  const sensitivityGrid: SensitivityCell[] = sensitivityBps.map((bps) => {
    const mod = simulateRuleOnRange(
      dataset.rows,
      rule,
      startIdx,
      endIdx,
      bps,
      'sens_mod',
      undefined,
      cashYieldMode,
      { enabled: true, shortTermRate: 0.24, longTermRate: 0.15 },
    );
    const high = simulateRuleOnRange(
      dataset.rows,
      rule,
      startIdx,
      endIdx,
      bps,
      'sens_high',
      undefined,
      cashYieldMode,
      { enabled: true, shortTermRate: 0.37, longTermRate: 0.2 },
    );
    return {
      costBps: bps,
      preTaxCagr: mod.metrics.cagr,
      moderateAfterTaxCagr: mod.taxSummary.afterTaxCagr,
      highBracketAfterTaxCagr: high.taxSummary.afterTaxCagr,
      endingPreTax: mod.metrics.endingValue,
      endingModerateAfterTax: mod.taxSummary.afterTaxEndingValue,
    };
  });

  return {
    rule,
    ruleDescription: describeRulePlainEnglish(rule),
    periodId,
    periodLabel: periodCfg.label,
    startDate: dataset.rows[startIdx].date,
    endDate: dataset.rows[endIdx].date,
    costBps,
    cashAnnualRate: ENGINE_DEFAULTS.cashAnnualRate,
    cashYieldMode,
    taxConfig,
    isSyntheticData: dataset.isSynthetic,
    strategy,
    baselines: {
      spy,
      equalWeight,
      sixtyForty,
    },
    stressTest,
    verdict,
    sensitivityGrid,
  };
}
