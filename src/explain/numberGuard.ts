/**
 * Number Guard: verifies that every numeric value appearing in an AI-generated narration
 * matches a number computed by the deterministic backtest engine.
 * If ANY unauthorized or hallucinated number appears, narration is rejected and template fallback is used.
 */

import { FullBacktestReport } from '../engine/backtest.ts';

export interface NumberGuardResult {
  passed: boolean;
  extractedNumbers: string[];
  unauthorizedNumbers: string[];
}

/**
 * Collect all canonical numeric values that legitimately appear in a backtest report.
 */
export function buildAllowedNumberSet(report: FullBacktestReport): number[] {
  const allowed: number[] = [];

  const add = (n: number) => {
    if (!Number.isFinite(n)) return;
    allowed.push(n);
    allowed.push(Math.abs(n));
    allowed.push(Number(n.toFixed(0)));
    allowed.push(Number(n.toFixed(1)));
    allowed.push(Number(n.toFixed(2)));
    allowed.push(Number(Math.abs(n).toFixed(0)));
    allowed.push(Number(Math.abs(n).toFixed(1)));
    allowed.push(Number(Math.abs(n).toFixed(2)));
  };

  const addPct = (decimal: number) => {
    add(decimal);
    add(decimal * 100);
  };

  const addMetrics = (m: FullBacktestReport['strategy']['metrics']) => {
    addPct(m.totalReturn);
    addPct(m.cagr);
    addPct(m.annualizedVolatility);
    add(m.sharpeRatio);
    addPct(m.maxDrawdown);
    add(m.trades);
    add(m.endingValue);
    add(m.tradingDays);
  };

  // Fixed documented engine constants
  add(0);
  add(1);
  add(2);
  add(3); // 3 baselines
  add(5); // 5-year rolling window
  add(6); // 6 ETFs
  add(40); // 60/40
  add(60); // 60/40 and 60% verdict threshold
  add(100); // $100 starting capital
  add(report.costBps);
  add(report.cashAnnualRate);

  // Rule parameters
  if (report.rule.params.smaWindow !== undefined) {
    add(report.rule.params.smaWindow);
  }
  if (report.rule.params.weights) {
    for (const w of Object.values(report.rule.params.weights)) {
      addPct(w);
    }
  }
  add(report.rule.assets.length);
  if (report.rule.assets.length > 0) {
    add(100 / report.rule.assets.length);
  }

  // Dates (years, months, days)
  const dateStrings = [
    report.startDate,
    report.endDate,
    report.stressTest.worstWindowStartDate ?? '',
  ];
  for (const ds of dateStrings) {
    const parts = ds.split('-').map(Number);
    for (const p of parts) {
      if (Number.isFinite(p) && p > 0) add(p);
    }
  }

  // Metrics for strategy + all 3 baselines
  addMetrics(report.strategy.metrics);
  addMetrics(report.baselines.spy.metrics);
  addMetrics(report.baselines.equalWeight.metrics);
  addMetrics(report.baselines.sixtyForty.metrics);

  // Stress test numbers
  add(report.stressTest.windowYears);
  add(report.stressTest.windowCount);
  addPct(report.stressTest.vsSpy.winRate);
  add(report.stressTest.vsSpy.wins);
  addPct(report.stressTest.vsSpy.medianDiff);
  addPct(report.stressTest.vsEqualWeight.winRate);
  add(report.stressTest.vsEqualWeight.wins);
  addPct(report.stressTest.vsEqualWeight.medianDiff);
  addPct(report.stressTest.vsSixtyForty.winRate);
  add(report.stressTest.vsSixtyForty.wins);
  addPct(report.stressTest.vsSixtyForty.medianDiff);
  addPct(report.stressTest.worstWindowDrawdown);

  return allowed;
}

/**
 * Extract all numeric tokens from text (handles negative signs, commas, decimals, $, %).
 */
export function extractNumbersFromText(text: string): Array<{ raw: string; value: number }> {
  // Match optional sign, optional $, digits with optional commas, optional decimal part, optional %
  const regex = /(?<![A-Za-z0-9_])-?\$?\d{1,3}(?:,\d{3})*(?:\.\d+)?%?(?![A-Za-z0-9_])|-?\$?\d+(?:\.\d+)?%?/g;
  const out: Array<{ raw: string; value: number }> = [];
  let match: RegExpExecArray | null;
  while ((match = regex.exec(text)) !== null) {
    const raw = match[0];
    const cleaned = raw.replace(/[$,%]/g, '');
    const value = Number(cleaned);
    if (Number.isFinite(value)) {
      out.push({ raw, value });
    }
  }
  return out;
}

/**
 * Verify every number in `narrationText` exists in `report`'s deterministic engine output.
 */
export function verifyNarrationNumbers(
  narrationText: string,
  report: FullBacktestReport,
): NumberGuardResult {
  const allowed = buildAllowedNumberSet(report);
  const tokens = extractNumbersFromText(narrationText);
  const unauthorized: string[] = [];

  for (const tok of tokens) {
    // Allow tiny formatting rounding tolerance (<= 0.06, e.g., 12.34% -> 12.3%)
    const matched = allowed.some((a) => Math.abs(a - tok.value) <= 0.06 || Math.abs(a - Math.abs(tok.value)) <= 0.06);
    if (!matched) {
      unauthorized.push(tok.raw);
    }
  }

  return {
    passed: unauthorized.length === 0,
    extractedNumbers: tokens.map((t) => t.raw),
    unauthorizedNumbers: unauthorized,
  };
}
