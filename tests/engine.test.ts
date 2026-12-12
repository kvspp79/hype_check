import { describe, expect, it } from 'vitest';
import {
  PriceDataset,
  PriceRow,
  StrategyMetrics,
  computeMetrics,
  computeTargetWeightsForClose,
  computeVerdict,
  runBacktest,
  simulateRuleOnRange,
} from '../src/engine/index.ts';

function makeRow(date: string, spy: number, agg = 100): PriceRow {
  return {
    date,
    prices: { SPY: spy, QQQ: spy, AGG: agg, GLD: 100, EFA: 100, VNQ: 100 },
  };
}

describe('Engine — No Look-Ahead Guarantee', () => {
  it('trend signal at execution close uses strictly closes up to t-1 (never t or later)', () => {
    const baseRows: PriceRow[] = [
      makeRow('2020-01-02', 100),
      makeRow('2020-01-03', 100),
      makeRow('2020-01-06', 100),
      makeRow('2020-01-07', 100),
      makeRow('2020-01-08', 105), // day 4: above 5-day SMA (101)
      makeRow('2020-01-09', 80), // day 5: big drop occurs at close 5
      makeRow('2020-01-10', 80),
    ];

    const mutatedFutureRows: PriceRow[] = baseRows.map((r, i) =>
      i >= 5 ? makeRow(r.date, 500) : r,
    );

    const rule = { ruleType: 'trend' as const, assets: ['SPY' as const], params: { smaWindow: 5 } };

    // Signal executed at close of index 5 must ONLY read indices 0..4 (<= t-1)
    const wBase = computeTargetWeightsForClose(baseRows, rule, 5, false);
    const wMutated = computeTargetWeightsForClose(mutatedFutureRows, rule, 5, false);

    expect(wBase).toEqual(wMutated);
    expect(wBase?.SPY).toBe(1);

    // And at close of index 6, baseRows sees day 5 crash (80 < SMA) -> goes to cash,
    // while mutatedFutureRows sees day 5 spike (500 > SMA) -> stays invested.
    const wBaseNext = computeTargetWeightsForClose(baseRows, rule, 6, false);
    const wMutatedNext = computeTargetWeightsForClose(mutatedFutureRows, rule, 6, false);
    expect(wBaseNext?.SPY).toBe(0);
    expect(wMutatedNext?.SPY).toBe(1);
  });
});

describe('Engine — Transaction Cost Application', () => {
  it('deducts exact basis-point turnover cost when switching from invested to cash', () => {
    const rows: PriceRow[] = [
      makeRow('2020-01-02', 100),
      makeRow('2020-01-03', 100),
      makeRow('2020-01-06', 100),
      makeRow('2020-01-07', 100),
      makeRow('2020-01-08', 110), // close 4 > SMA -> enter SPY at close 5
      makeRow('2020-01-09', 110), // close 5: flat price, enters SPY (turnover = 1.0)
      makeRow('2020-01-10', 110), // close 6: holds SPY
    ];

    const rule = { ruleType: 'trend' as const, assets: ['SPY' as const], params: { smaWindow: 5 } };

    const zeroCost = simulateRuleOnRange(rows, rule, 4, 6, 0);
    const fiftyBps = simulateRuleOnRange(rows, rule, 4, 6, 50); // 0.50% per 1.0 turnover

    expect(zeroCost.metrics.trades).toBe(1);
    expect(fiftyBps.metrics.trades).toBe(1);
    expect(zeroCost.metrics.endingValue).toBeCloseTo(100, 6);
    // Turnover = 1.0 (0 -> 1.0 SPY), cost = 50 bps = 0.005 -> $100 * (1 - 0.005) = $99.50
    expect(fiftyBps.metrics.endingValue).toBeCloseTo(99.5, 6);
  });
});

describe('Engine — Hand-Computed Metrics', () => {
  it('computes exact total return, max drawdown, CAGR, and zero-volatility Sharpe', () => {
    // 1-year equity path: 100 -> 120 -> 90 -> 121
    // Total return: (121 / 100) - 1 = +21%
    // Max drawdown: (90 / 120) - 1 = -25%
    const curve = [
      { date: '2020-01-01', value: 100 },
      { date: '2020-05-01', value: 120 },
      { date: '2020-09-01', value: 90 },
      { date: '2021-01-01', value: 121 },
    ];
    const m = computeMetrics(curve, 3);
    expect(m.totalReturn).toBeCloseTo(0.21, 6);
    expect(m.maxDrawdown).toBeCloseTo(-0.25, 6);
    // 366 days in leap year 2020 -> years = 366 / 365.25 -> CAGR ~= 20.95%
    expect(m.cagr).toBeCloseTo(Math.pow(1.21, 365.25 / 366) - 1, 5);
    expect(m.trades).toBe(3);

    // Constant curve has 0 volatility and 0 Sharpe
    const flat = computeMetrics(
      [
        { date: '2020-01-01', value: 100 },
        { date: '2020-01-02', value: 100 },
        { date: '2020-01-03', value: 100 },
      ],
      0,
    );
    expect(flat.annualizedVolatility).toBe(0);
    expect(flat.sharpeRatio).toBe(0);
  });
});

describe('Engine — Deterministic Verdict Logic', () => {
  const mk = (cagr: number, maxDrawdown = -0.2): StrategyMetrics => ({
    totalReturn: cagr * 5,
    cagr,
    annualizedVolatility: 0.15,
    sharpeRatio: cagr / 0.15,
    maxDrawdown,
    trades: 10,
    endingValue: 100 * (1 + cagr * 5),
    tradingDays: 1260,
  });

  const baselines = {
    spy: mk(0.1, -0.34),
    equalWeight: mk(0.08, -0.25),
    sixtyForty: mk(0.07, -0.2),
  };

  it('returns "Held up" only when beating all 3 baselines on CAGR AND >= 60% rolling SPY windows', () => {
    const heldUp = computeVerdict(mk(0.12, -0.22), baselines, 0.65);
    expect(heldUp.verdict).toBe('Held up');
    expect(heldUp.beatsAllBaselinesCagr).toBe(true);
    expect(heldUp.beatsSpyRolling60Pct).toBe(true);

    // Beat all 3 on CAGR, but only 55% rolling windows -> Mixed
    const mixedTiming = computeVerdict(mk(0.12, -0.22), baselines, 0.55);
    expect(mixedTiming.verdict).toBe('Mixed');
  });

  it('returns "Didn\'t hold up" when losing to all 3 baselines on CAGR and flags drawdown trade-off', () => {
    const failed = computeVerdict(mk(0.05, -0.14), baselines, 0.2);
    expect(failed.verdict).toBe("Didn't hold up");
    expect(failed.losesAllBaselinesCagr).toBe(true);
    expect(failed.loweredDrawdownButLoweredReturn).toBe(true);
  });

  it('runs full backtest cleanly on a multi-year synthetic dataset', () => {
    const rows: PriceRow[] = [];
    const start = new Date('2015-01-02T00:00:00Z');
    let spy = 100;
    let agg = 100;
    for (let i = 0; i < 1600; i++) {
      const dt = new Date(start.getTime() + i * 86400_000);
      if (dt.getUTCDay() === 0 || dt.getUTCDay() === 6) continue;
      spy *= 1 + (i % 5 === 0 ? -0.002 : 0.0012);
      agg *= 1 + 0.0002;
      rows.push(makeRow(dt.toISOString().slice(0, 10), spy, agg));
    }
    const ds: PriceDataset = {
      rows,
      startDate: rows[0].date,
      endDate: rows[rows.length - 1].date,
      isSynthetic: true,
    };
    const report = runBacktest(
      ds,
      { ruleType: 'fixed_mix', assets: ['SPY', 'AGG'], params: { weights: { SPY: 0.6, AGG: 0.4 } } },
      { startDate: rows[0].date, endDate: rows[rows.length - 1].date, costBps: 5 },
    );
    expect(report.strategy.equityCurve.length).toBe(rows.length);
    expect(report.strategy.metrics.trades).toBeGreaterThan(10);
    expect(report.sensitivityGrid.length).toBe(4);
  });

  it('earns higher ending value with 3-month T-bill cash proxy than 0% cash when holding cash', () => {
    const rows: PriceRow[] = [];
    const start = new Date('2023-01-03T00:00:00Z');
    // Declining SPY so 5-day SMA trend stays mostly in cash during 2023 (5.07% T-bill year)
    let spy = 100;
    for (let i = 0; i < 260; i++) {
      const dt = new Date(start.getTime() + i * 86400_000);
      if (dt.getUTCDay() === 0 || dt.getUTCDay() === 6) continue;
      spy *= 0.999;
      rows.push(makeRow(dt.toISOString().slice(0, 10), spy, 100));
    }
    const rule = { ruleType: 'trend' as const, assets: ['SPY' as const], params: { smaWindow: 5 } };
    const zeroCash = simulateRuleOnRange(rows, rule, 10, rows.length - 1, 0, 's1', 's1', 'zero');
    const tbillCash = simulateRuleOnRange(rows, rule, 10, rows.length - 1, 0, 's2', 's2', 'tbill');

    expect(zeroCash.metrics.endingValue).toBeCloseTo(100, 3);
    expect(tbillCash.metrics.endingValue).toBeGreaterThan(103);
  });

  it('computes positive tax drag when active trading realizes taxable capital gains', () => {
    const rows: PriceRow[] = [];
    const start = new Date('2020-01-02T00:00:00Z');
    let spy = 100;
    let agg = 100;
    for (let i = 0; i < 600; i++) {
      const dt = new Date(start.getTime() + i * 86400_000);
      if (dt.getUTCDay() === 0 || dt.getUTCDay() === 6) continue;
      spy *= 1.0018;
      agg *= 1.0001;
      rows.push(makeRow(dt.toISOString().slice(0, 10), spy, agg));
    }
    const rule = {
      ruleType: 'fixed_mix' as const,
      assets: ['SPY' as const, 'AGG' as const],
      params: { weights: { SPY: 0.6, AGG: 0.4 } },
    };
    const taxed = simulateRuleOnRange(rows, rule, 0, rows.length - 1, 5, 'tx', 'tx', 'zero', {
      enabled: true,
      shortTermRate: 0.24,
      longTermRate: 0.15,
    });
    expect(taxed.taxSummary.totalTaxesPaid).toBeGreaterThan(0);
    expect(taxed.taxSummary.afterTaxEndingValue).toBeLessThan(taxed.metrics.endingValue);
  });
});
