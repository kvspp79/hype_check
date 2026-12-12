/**
 * Deterministic metrics and verdict logic.
 * Pure TypeScript — zero UI or network imports.
 */

import { ENGINE_DEFAULTS } from './data.ts';

export interface StrategyMetrics {
  totalReturn: number; // e.g., 1.85 for +185%
  cagr: number; // e.g., 0.105 for +10.5%
  annualizedVolatility: number; // e.g., 0.162 for 16.2%
  sharpeRatio: number; // rf = 0
  maxDrawdown: number; // negative decimal, e.g., -0.337 for -33.7%
  trades: number;
  endingValue: number; // growth of $100
  tradingDays: number;
}

export interface EquityPoint {
  date: string;
  value: number; // starts at 100
}

export type VerdictLabel = 'Held up' | "Didn't hold up" | 'Mixed';

export interface VerdictResult {
  verdict: VerdictLabel;
  beatsAllBaselinesCagr: boolean;
  losesAllBaselinesCagr: boolean;
  beatsSpyRolling60Pct: boolean;
  spyRollingWinRate: number;
  loweredDrawdownButLoweredReturn: boolean;
  summaryReason: string;
}

/**
 * Compute calendar years elapsed between two ISO YYYY-MM-DD dates.
 */
export function yearsBetweenDates(startDate: string, endDate: string, fallbackDays: number): number {
  const startMs = Date.parse(`${startDate}T00:00:00Z`);
  const endMs = Date.parse(`${endDate}T00:00:00Z`);
  if (Number.isFinite(startMs) && Number.isFinite(endMs) && endMs > startMs) {
    return (endMs - startMs) / (365.25 * 24 * 60 * 60 * 1000);
  }
  return Math.max(fallbackDays / ENGINE_DEFAULTS.tradingDaysPerYear, 1 / 252);
}

/**
 * Compute all required metrics from an equity curve and trade count.
 */
export function computeMetrics(equityCurve: EquityPoint[], trades: number): StrategyMetrics {
  if (equityCurve.length < 2) {
    return {
      totalReturn: 0,
      cagr: 0,
      annualizedVolatility: 0,
      sharpeRatio: 0,
      maxDrawdown: 0,
      trades,
      endingValue: equityCurve[0]?.value ?? 100,
      tradingDays: equityCurve.length,
    };
  }

  const startVal = equityCurve[0].value;
  const endVal = equityCurve[equityCurve.length - 1].value;
  const totalReturn = endVal / startVal - 1;

  const years = yearsBetweenDates(
    equityCurve[0].date,
    equityCurve[equityCurve.length - 1].date,
    equityCurve.length - 1,
  );
  const cagr = endVal > 0 && startVal > 0 ? Math.pow(endVal / startVal, 1 / years) - 1 : -1;

  const dailyReturns: number[] = [];
  let peak = equityCurve[0].value;
  let maxDrawdown = 0;

  for (let i = 1; i < equityCurve.length; i++) {
    const prev = equityCurve[i - 1].value;
    const curr = equityCurve[i].value;
    dailyReturns.push(prev > 0 ? curr / prev - 1 : 0);

    if (curr > peak) {
      peak = curr;
    }
    const dd = peak > 0 ? curr / peak - 1 : 0;
    if (dd < maxDrawdown) {
      maxDrawdown = dd;
    }
  }

  const n = dailyReturns.length;
  const mean = dailyReturns.reduce((acc, r) => acc + r, 0) / n;
  let variance = 0;
  if (n > 1) {
    for (let i = 0; i < n; i++) {
      const diff = dailyReturns[i] - mean;
      variance += diff * diff;
    }
    variance /= n - 1; // sample variance
  }
  const stdDaily = Math.sqrt(variance);
  const annualizedVolatility = stdDaily * Math.sqrt(ENGINE_DEFAULTS.tradingDaysPerYear);
  const sharpeRatio =
    stdDaily > 1e-12 ? (mean / stdDaily) * Math.sqrt(ENGINE_DEFAULTS.tradingDaysPerYear) : 0;

  return {
    totalReturn,
    cagr,
    annualizedVolatility,
    sharpeRatio,
    maxDrawdown,
    trades,
    endingValue: endVal,
    tradingDays: equityCurve.length,
  };
}

/**
 * Deterministic Verdict Rule (documented on Method page):
 * - "Held up" if it beat all three baselines on CAGR AND beat at least 60% of rolling 5-year windows against SPY buy-and-hold.
 * - "Didn't hold up" if it lost to all three baselines on CAGR.
 * - Otherwise "Mixed".
 * Also flags when the rule lowered max drawdown compared to SPY buy-and-hold while also lowering CAGR.
 */
export function computeVerdict(
  ruleMetrics: StrategyMetrics,
  baselines: {
    spy: StrategyMetrics;
    equalWeight: StrategyMetrics;
    sixtyForty: StrategyMetrics;
  },
  spyRollingWinRate: number,
): VerdictResult {
  const eps = 1e-9;
  const beatsAllBaselinesCagr =
    ruleMetrics.cagr > baselines.spy.cagr + eps &&
    ruleMetrics.cagr > baselines.equalWeight.cagr + eps &&
    ruleMetrics.cagr > baselines.sixtyForty.cagr + eps;

  const losesAllBaselinesCagr =
    ruleMetrics.cagr < baselines.spy.cagr - eps &&
    ruleMetrics.cagr < baselines.equalWeight.cagr - eps &&
    ruleMetrics.cagr < baselines.sixtyForty.cagr - eps;

  const beatsSpyRolling60Pct = spyRollingWinRate >= ENGINE_DEFAULTS.verdictMinSpyWinRate - eps;

  const loweredDrawdownButLoweredReturn =
    Math.abs(ruleMetrics.maxDrawdown) < Math.abs(baselines.spy.maxDrawdown) - 0.005 &&
    ruleMetrics.cagr < baselines.spy.cagr - 0.001;

  let verdict: VerdictLabel;
  let summaryReason: string;

  if (beatsAllBaselinesCagr && beatsSpyRolling60Pct) {
    verdict = 'Held up';
    summaryReason = `Beat all three baselines on CAGR (${formatPct(ruleMetrics.cagr)}) and outperformed SPY buy-and-hold in ${(spyRollingWinRate * 100).toFixed(1)}% of rolling 5-year windows (threshold: 60%).`;
  } else if (losesAllBaselinesCagr) {
    verdict = "Didn't hold up";
    summaryReason = `Trailed all three baselines on CAGR (${formatPct(ruleMetrics.cagr)} vs SPY ${formatPct(baselines.spy.cagr)}, Equal-Weight ${formatPct(baselines.equalWeight.cagr)}, and 60/40 ${formatPct(baselines.sixtyForty.cagr)}).`;
  } else {
    verdict = 'Mixed';
    if (beatsAllBaselinesCagr && !beatsSpyRolling60Pct) {
      summaryReason = `Beat all three baselines on overall CAGR (${formatPct(ruleMetrics.cagr)}), but only beat SPY in ${(spyRollingWinRate * 100).toFixed(1)}% of rolling 5-year start-date windows (below the 60% consistency bar).`;
    } else {
      summaryReason = `Beat some baselines on CAGR but trailed others (${formatPct(ruleMetrics.cagr)} vs SPY ${formatPct(baselines.spy.cagr)}, Equal-Weight ${formatPct(baselines.equalWeight.cagr)}, 60/40 ${formatPct(baselines.sixtyForty.cagr)}).`;
    }
  }

  return {
    verdict,
    beatsAllBaselinesCagr,
    losesAllBaselinesCagr,
    beatsSpyRolling60Pct,
    spyRollingWinRate,
    loweredDrawdownButLoweredReturn,
    summaryReason,
  };
}

export function formatPct(val: number, decimals = 1): string {
  return `${(val * 100).toFixed(decimals)}%`;
}
