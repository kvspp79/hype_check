/**
 * Deterministic template-based plain-English explainer.
 * Supports two reading levels: "simple" and "detailed".
 * Every result includes: "What this means", "What could go wrong", "What to verify yourself".
 */

import { FullBacktestReport } from '../engine/backtest.ts';
import { formatPct } from '../engine/metrics.ts';
import { RedFlagMatch } from '../parser/schema.ts';

export type ReadingLevel = 'simple' | 'detailed';

export interface StructuredExplanation {
  readingLevel: ReadingLevel;
  headline: string;
  whatThisMeans: string;
  whatCouldGoWrong: string;
  whatToVerify: string;
  drawdownNote: string | null;
  source: 'template' | 'gemini';
  checkedAgainstEngine: boolean;
}

export function buildTemplateExplanation(
  report: FullBacktestReport,
  readingLevel: ReadingLevel,
  redFlags: RedFlagMatch[] = [],
): StructuredExplanation {
  const { strategy, baselines, stressTest, verdict } = report;
  const s = strategy.metrics;
  const spy = baselines.spy.metrics;
  const eq = baselines.equalWeight.metrics;
  const sf = baselines.sixtyForty.metrics;

  const endStrategy = `$${s.endingValue.toFixed(2)}`;
  const endSpy = `$${spy.endingValue.toFixed(2)}`;
  const endEq = `$${eq.endingValue.toFixed(2)}`;
  const endSf = `$${sf.endingValue.toFixed(2)}`;
  const spyWinPct = `${(stressTest.vsSpy.winRate * 100).toFixed(1)}%`;
  const eqWinPct = `${(stressTest.vsEqualWeight.winRate * 100).toFixed(1)}%`;
  const sfWinPct = `${(stressTest.vsSixtyForty.winRate * 100).toFixed(1)}%`;

  const drawdownNote = verdict.loweredDrawdownButLoweredReturn
    ? `Trade-off spotted: this rule cut the worst peak-to-trough drop to ${formatPct(s.maxDrawdown)} (compared with ${formatPct(spy.maxDrawdown)} for SPY buy-and-hold), but you gave up annual return (${formatPct(s.cagr)} vs ${formatPct(spy.cagr)} CAGR). Lower risk came with lower growth.`
    : null;

  const cashDesc =
    report.cashYieldMode === 'tbill'
      ? '3-month T-bill proxy (BIL) yield on cash'
      : '0% return on cash';

  const taxNote =
    strategy.taxSummary.enabled
      ? ` After estimated taxes (${Math.round(strategy.taxSummary.shortTermRate * 100)}% short-term / ${Math.round(strategy.taxSummary.longTermRate * 100)}% long-term realized capital gains), $100 ended at $${strategy.taxSummary.afterTaxEndingValue.toFixed(2)} (${formatPct(strategy.taxSummary.afterTaxCagr)} CAGR, an estimated ${formatPct(strategy.taxSummary.annualTaxDragCagr)} annual tax drag).`
      : '';

  if (readingLevel === 'simple') {
    const headline =
      verdict.verdict === 'Held up'
        ? `This rule beat all three simple benchmarks in ${report.periodLabel} and stayed ahead in ${spyWinPct} of rolling 5-year start dates.`
        : verdict.verdict === "Didn't hold up"
          ? `This rule lagged all three simple benchmarks in ${report.periodLabel} after trading costs.`
          : `This rule gave mixed results in ${report.periodLabel}—beating some benchmarks while trailing others.`;

    const whatThisMeans = [
      `If you put $100 into this rule from ${report.startDate} to ${report.endDate}, it grew to ${endStrategy} (${formatPct(s.cagr)} per year, ${formatPct(s.totalReturn)} total) after ${s.trades} trades at ${report.costBps} bps cost per unit of turnover with ${cashDesc}.${taxNote}`,
      `Over the same dates, $100 in SPY buy-and-hold grew to ${endSpy} (${formatPct(spy.cagr)}/yr), equal-weight buy-and-hold grew to ${endEq} (${formatPct(eq.cagr)}/yr), and a 60/40 SPY/AGG mix grew to ${endSf} (${formatPct(sf.cagr)}/yr).`,
      `Across ${stressTest.windowCount} rolling 5-year starting months, the rule beat SPY ${spyWinPct} of the time (median difference: ${formatPct(stressTest.vsSpy.medianDiff)}).`,
      drawdownNote ? drawdownNote : '',
    ]
      .filter(Boolean)
      .join(' ');

    const whatCouldGoWrong = [
      `The rule's worst drop from a peak was ${formatPct(s.maxDrawdown)}, and its worst 5-year window drawdown was ${formatPct(stressTest.worstWindowDrawdown)}.`,
      `This test uses ${cashDesc} and a fixed ${report.costBps} bps cost assumption—real spreads, slippage, and changing tax rules can shrink real-world results.`,
      `A rule that worked in ${report.startDate.slice(0, 4)}–${report.endDate.slice(0, 4)} can still fail in future inflation, interest-rate, or recession regimes.`,
      redFlags.length > 0
        ? `Watch out: the wording also triggered ${redFlags.length} hype red flag${redFlags.length === 1 ? '' : 's'}, which is a warning sign to scrutinize the source closely.`
        : '',
    ]
      .filter(Boolean)
      .join(' ');

    const whatToVerify =
      'Check whether the original claim mentions fees, taxes, and a full market cycle (not just cherry-picked dates). Switch between 2015–2025 and 2005–2014, toggle T-bill cash yield, and inspect the tax-drag table above.';

    return {
      readingLevel: 'simple',
      headline,
      whatThisMeans,
      whatCouldGoWrong,
      whatToVerify,
      drawdownNote,
      source: 'template',
      checkedAgainstEngine: true,
    };
  }

  // Detailed reading level
  const headline = `Verdict: ${verdict.verdict}. ${verdict.summaryReason}`;

  const whatThisMeans = [
    `Rule tested: ${report.ruleDescription}`,
    `Over ${report.startDate} to ${report.endDate} (${s.tradingDays} trading days, ${report.costBps} bps turnover cost, ${cashDesc}), $100 compounded to ${endStrategy}: Total Return ${formatPct(s.totalReturn)}, CAGR ${formatPct(s.cagr)}, Annualised Volatility ${formatPct(s.annualizedVolatility)}, Sharpe Ratio ${s.sharpeRatio.toFixed(2)} (rf = 0), Max Drawdown ${formatPct(s.maxDrawdown)}, across ${s.trades} executed trades.${taxNote}`,
    `Baselines: SPY Buy & Hold ended at ${endSpy} (CAGR ${formatPct(spy.cagr)}, Vol ${formatPct(spy.annualizedVolatility)}, Sharpe ${spy.sharpeRatio.toFixed(2)}, Max DD ${formatPct(spy.maxDrawdown)}); ${baselines.equalWeight.label} ended at ${endEq} (CAGR ${formatPct(eq.cagr)}, Sharpe ${eq.sharpeRatio.toFixed(2)}, Max DD ${formatPct(eq.maxDrawdown)}); 60/40 SPY/AGG ended at ${endSf} (CAGR ${formatPct(sf.cagr)}, Sharpe ${sf.sharpeRatio.toFixed(2)}, Max DD ${formatPct(sf.maxDrawdown)}).`,
    `Start-date sensitivity (${stressTest.windowCount} monthly rolling 5-year windows): beat SPY in ${spyWinPct} of windows (median total-return spread ${formatPct(stressTest.vsSpy.medianDiff)}), beat Equal-Weight in ${eqWinPct} (median spread ${formatPct(stressTest.vsEqualWeight.medianDiff)}), and beat 60/40 in ${sfWinPct} (median spread ${formatPct(stressTest.vsSixtyForty.medianDiff)}).`,
    drawdownNote ? drawdownNote : '',
  ]
    .filter(Boolean)
    .join(' ');

  const whatCouldGoWrong = [
    `Drawdown and regime risk: maximum drawdown reached ${formatPct(s.maxDrawdown)} overall and ${formatPct(stressTest.worstWindowDrawdown)} in the worst rolling 5-year window${stressTest.worstWindowStartDate ? ` (starting ${stressTest.worstWindowStartDate})` : ''}.`,
    `Model assumptions: signals use prior-day adjusted closes (no look-ahead) and execute at the next close with ${report.costBps} bps per unit of risky-asset turnover; cash earns 0% (no Treasury bill yield credited) and taxable capital gains from ${s.trades} trades are excluded.`,
    `Universe & survivorship limits: testing is limited to six liquid US ETFs (SPY, QQQ, AGG, GLD, EFA, VNQ) and does not account for fund expense changes, bid-ask widening during crashes, or investor behavior during prolonged underperformance.`,
    redFlags.length > 0
      ? `Language audit: ${redFlags.length} consumer-protection red flag${redFlags.length === 1 ? '' : 's'} detected in the claim text.`
      : '',
  ]
    .filter(Boolean)
    .join(' ');

  const whatToVerify =
    '1) Compare both fixed periods (Development 2005–2014 and Test 2015–2025) to check for regime dependence. 2) Test higher transaction costs (e.g., 15–25 bps) using the cost slider to inspect fee sensitivity. 3) Verify the exact dates, benchmark, dividend reinvestment, and after-tax impact of any claim you encounter online.';

  return {
    readingLevel: 'detailed',
    headline,
    whatThisMeans,
    whatCouldGoWrong,
    whatToVerify,
    drawdownNote,
    source: 'template',
    checkedAgainstEngine: true,
  };
}
