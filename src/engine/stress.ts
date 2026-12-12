/**
 * Rolling 5-year monthly start-date stress test.
 * Evaluates sensitivity to when an investor starts following a rule.
 */

import { ENGINE_DEFAULTS, PriceRow } from './data.ts';
import {
  buildEqualWeightMap,
  buildSixtyFortyRule,
  buildSpyWeights,
  simulateBuyAndHoldOnRange,
  simulateRuleOnRange,
} from './backtest.ts';
import { StrategyRule } from './rules.ts';

export interface StressWindowPoint {
  startDate: string;
  endDate: string;
  ruleReturn: number;
  spyReturn: number;
  equalWeightReturn: number;
  sixtyFortyReturn: number;
  diffVsSpy: number;
  diffVsEqualWeight: number;
  diffVsSixtyForty: number;
  ruleMaxDrawdown: number;
}

export interface BaselineStressSummary {
  winRate: number; // fraction [0, 1]
  wins: number;
  medianDiff: number; // median(ruleTotalReturn - baselineTotalReturn)
}

export interface StressTestResult {
  windowYears: number;
  windowCount: number;
  vsSpy: BaselineStressSummary;
  vsEqualWeight: BaselineStressSummary;
  vsSixtyForty: BaselineStressSummary;
  worstWindowDrawdown: number; // negative decimal
  worstWindowStartDate: string | null;
  windows: StressWindowPoint[];
}

function addYearsIso(isoDate: string, years: number): string {
  const [y, m, d] = isoDate.split('-').map(Number);
  const nextYear = y + years;
  const dt = new Date(Date.UTC(nextYear, m - 1, d));
  const yy = dt.getUTCFullYear();
  const mm = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(dt.getUTCDate()).padStart(2, '0');
  return `${yy}-${mm}-${dd}`;
}

export function median(values: number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 1) {
    return sorted[mid];
  }
  return (sorted[mid - 1] + sorted[mid]) / 2;
}

/**
 * Run the rule and all three baselines over every rolling 5-year window
 * starting on the first trading day of each calendar month within [periodStartIdx..periodEndIdx].
 */
export function runStartDateStressTest(
  rows: PriceRow[],
  rule: StrategyRule,
  periodStartIdx: number,
  periodEndIdx: number,
  costBps: number,
  windowYears = ENGINE_DEFAULTS.stressWindowYears,
  cashYieldMode: 'zero' | 'tbill' = 'zero',
): StressTestResult {
  const periodEndDate = rows[periodEndIdx].date;
  const spyWeights = buildSpyWeights();
  const eqWeights = buildEqualWeightMap(rule.assets);
  const sixtyFortyRule = buildSixtyFortyRule();

  // Identify first trading day of each month inside [periodStartIdx..periodEndIdx]
  const monthStartIndices: number[] = [];
  let lastYm = '';
  for (let i = periodStartIdx; i <= periodEndIdx; i++) {
    const ym = rows[i].date.slice(0, 7);
    if (ym !== lastYm) {
      monthStartIndices.push(i);
      lastYm = ym;
    }
  }

  const windows: StressWindowPoint[] = [];

  for (const wStartIdx of monthStartIndices) {
    const startDate = rows[wStartIdx].date;
    const targetEndDate = addYearsIso(startDate, windowYears);
    if (targetEndDate > periodEndDate) {
      break;
    }

    // Find last trading day <= targetEndDate inside [wStartIdx..periodEndIdx]
    let wEndIdx = -1;
    for (let j = wStartIdx + 1; j <= periodEndIdx; j++) {
      if (rows[j].date <= targetEndDate) {
        wEndIdx = j;
      } else {
        break;
      }
    }

    if (wEndIdx <= wStartIdx + 20) {
      continue;
    }

    const stratSim = simulateRuleOnRange(
      rows,
      rule,
      wStartIdx,
      wEndIdx,
      costBps,
      'strategy',
      undefined,
      cashYieldMode,
    );
    const spySim = simulateBuyAndHoldOnRange(rows, spyWeights, wStartIdx, wEndIdx, 'spy', 'SPY');
    const eqSim = simulateBuyAndHoldOnRange(rows, eqWeights, wStartIdx, wEndIdx, 'eq', 'EQ');
    const sfSim = simulateRuleOnRange(
      rows,
      sixtyFortyRule,
      wStartIdx,
      wEndIdx,
      costBps,
      'sf',
      '60/40',
      cashYieldMode,
    );

    const ruleReturn = stratSim.metrics.totalReturn;
    const spyReturn = spySim.metrics.totalReturn;
    const equalWeightReturn = eqSim.metrics.totalReturn;
    const sixtyFortyReturn = sfSim.metrics.totalReturn;

    windows.push({
      startDate,
      endDate: rows[wEndIdx].date,
      ruleReturn,
      spyReturn,
      equalWeightReturn,
      sixtyFortyReturn,
      diffVsSpy: ruleReturn - spyReturn,
      diffVsEqualWeight: ruleReturn - equalWeightReturn,
      diffVsSixtyForty: ruleReturn - sixtyFortyReturn,
      ruleMaxDrawdown: stratSim.metrics.maxDrawdown,
    });
  }

  const count = windows.length;
  const summarize = (diffs: number[]): BaselineStressSummary => {
    if (diffs.length === 0) {
      return { winRate: 0, wins: 0, medianDiff: 0 };
    }
    const wins = diffs.filter((d) => d > 1e-9).length;
    return {
      winRate: wins / diffs.length,
      wins,
      medianDiff: median(diffs),
    };
  };

  let worstWindowDrawdown = 0;
  let worstWindowStartDate: string | null = null;
  for (const w of windows) {
    if (w.ruleMaxDrawdown < worstWindowDrawdown) {
      worstWindowDrawdown = w.ruleMaxDrawdown;
      worstWindowStartDate = w.startDate;
    }
  }

  return {
    windowYears,
    windowCount: count,
    vsSpy: summarize(windows.map((w) => w.diffVsSpy)),
    vsEqualWeight: summarize(windows.map((w) => w.diffVsEqualWeight)),
    vsSixtyForty: summarize(windows.map((w) => w.diffVsSixtyForty)),
    worstWindowDrawdown,
    worstWindowStartDate,
    windows,
  };
}
