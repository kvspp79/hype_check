/**
 * Deterministic evaluation script (`npm run evaluate`).
 * Computes:
 * 1) Backtest performance of representative menu rules vs 3 baselines (Test 2015–2025, 5 bps)
 * 2) Parser accuracy on data/claims_labeled.csv (keyword parser vs naive "average" baseline + cached Gemini if present)
 * 3) Red-flag detector precision & recall vs naive "guaranteed" baseline
 * Writes structured JSON reports into results/ and updates README.md evaluation block if present.
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parsePricesCsv, runBacktest, StrategyRule } from '../src/engine/index.ts';
import { parseCsvRecords } from '../src/parser/csv.ts';
import { naiveParserBaseline, parseClaimWithKeywords } from '../src/parser/keywordParser.ts';
import { detectRedFlags, naiveRedFlagBaseline } from '../src/parser/redFlags.ts';

export interface StrategyEvalRow {
  name: string;
  ruleType: StrategyRule['ruleType'];
  assets: string[];
  cagrPct: number;
  totalReturnPct: number;
  volatilityPct: number;
  sharpe: number;
  maxDrawdownPct: number;
  trades: number;
  spyCagrPct: number;
  eqCagrPct: number;
  sixtyFortyCagrPct: number;
  spyRollingWinRatePct: number;
  medianDiffVsSpyPct: number;
  worstWindowDrawdownPct: number;
  verdict: string;
  loweredDrawdownButLoweredReturn: boolean;
}

export interface ClassificationMetrics {
  tp: number;
  fp: number;
  tn: number;
  fn: number;
  precisionPct: number;
  recallPct: number;
  f1Pct: number;
  accuracyPct: number;
}

export interface EvaluationSummary {
  generatedFrom: {
    pricesFile: string;
    claimsFile: string;
    period: string;
    costBps: number;
    cashRatePct: number;
    totalClaims: number;
  };
  strategies: StrategyEvalRow[];
  parser: {
    keyword: {
      testableAccuracyPct: number;
      ruleTypeAccuracyPct: number;
      correctTestable: number;
      correctRuleType: number;
      total: number;
    };
    naiveBaseline: {
      description: string;
      testableAccuracyPct: number;
      ruleTypeAccuracyPct: number;
      correctTestable: number;
      correctRuleType: number;
      total: number;
    };
    geminiCached: {
      status: string;
      testableAccuracyPct: number | null;
      ruleTypeAccuracyPct: number | null;
    };
  };
  redFlags: {
    ruleBased: ClassificationMetrics;
    naiveBaseline: ClassificationMetrics & { description: string };
  };
}

function round1(n: number): number {
  return Number(n.toFixed(1));
}
function round2(n: number): number {
  return Number(n.toFixed(2));
}

function computeClassification(
  pairs: Array<{ expected: boolean; predicted: boolean }>,
): ClassificationMetrics {
  let tp = 0;
  let fp = 0;
  let tn = 0;
  let fn = 0;
  for (const p of pairs) {
    if (p.expected && p.predicted) tp++;
    else if (!p.expected && p.predicted) fp++;
    else if (!p.expected && !p.predicted) tn++;
    else fn++;
  }
  const precision = tp + fp > 0 ? tp / (tp + fp) : 0;
  const recall = tp + fn > 0 ? tp / (tp + fn) : 0;
  const f1 = precision + recall > 0 ? (2 * precision * recall) / (precision + recall) : 0;
  const accuracy = pairs.length > 0 ? (tp + tn) / pairs.length : 0;

  return {
    tp,
    fp,
    tn,
    fn,
    precisionPct: round1(precision * 100),
    recallPct: round1(recall * 100),
    f1Pct: round1(f1 * 100),
    accuracyPct: round1(accuracy * 100),
  };
}

export function buildReadmeEvalMarkdown(summary: EvaluationSummary): string {
  const stratLines = [
    '| Strategy (Test 2015–2025, 5 bps) | CAGR | Total Return | Max DD | Sharpe | Trades | SPY 5y Win % | Verdict |',
    '|---|---:|---:|---:|---:|---:|---:|---|',
    ...summary.strategies.map(
      (s) =>
        `| ${s.name} | ${s.cagrPct.toFixed(1)}% | ${s.totalReturnPct.toFixed(1)}% | ${s.maxDrawdownPct.toFixed(1)}% | ${s.sharpe.toFixed(2)} | ${s.trades} | ${s.spyRollingWinRatePct.toFixed(1)}% | **${s.verdict}** |`,
    ),
  ].join('\n');

  const parserLines = [
    '| Parser | Testable Accuracy | Exact Rule-Type Accuracy | Notes |',
    '|---|---:|---:|---|',
    `| Keyword parser (offline) | ${summary.parser.keyword.testableAccuracyPct.toFixed(1)}% (${summary.parser.keyword.correctTestable}/${summary.parser.keyword.total}) | ${summary.parser.keyword.ruleTypeAccuracyPct.toFixed(1)}% (${summary.parser.keyword.correctRuleType}/${summary.parser.keyword.total}) | Deterministic regex/keyword rules |`,
    `| Naive baseline (\`"average"\` only) | ${summary.parser.naiveBaseline.testableAccuracyPct.toFixed(1)}% (${summary.parser.naiveBaseline.correctTestable}/${summary.parser.naiveBaseline.total}) | ${summary.parser.naiveBaseline.ruleTypeAccuracyPct.toFixed(1)}% (${summary.parser.naiveBaseline.correctRuleType}/${summary.parser.naiveBaseline.total}) | Simple keyword baseline |`,
    `| Gemini parser (cached) | ${summary.parser.geminiCached.testableAccuracyPct !== null ? `${summary.parser.geminiCached.testableAccuracyPct.toFixed(1)}%` : '—'} | ${summary.parser.geminiCached.ruleTypeAccuracyPct !== null ? `${summary.parser.geminiCached.ruleTypeAccuracyPct.toFixed(1)}%` : '—'} | ${summary.parser.geminiCached.status} |`,
  ].join('\n');

  const rf = summary.redFlags;
  const rfLines = [
    '| Red-Flag Detector | Precision | Recall | F1 | Accuracy |',
    '|---|---:|---:|---:|---:|',
    `| Rule-based detector (offline) | ${rf.ruleBased.precisionPct.toFixed(1)}% | ${rf.ruleBased.recallPct.toFixed(1)}% | ${rf.ruleBased.f1Pct.toFixed(1)}% | ${rf.ruleBased.accuracyPct.toFixed(1)}% |`,
    `| Naive baseline (\`"guaranteed"\` only) | ${rf.naiveBaseline.precisionPct.toFixed(1)}% | ${rf.naiveBaseline.recallPct.toFixed(1)}% | ${rf.naiveBaseline.f1Pct.toFixed(1)}% | ${rf.naiveBaseline.accuracyPct.toFixed(1)}% |`,
  ].join('\n');

  return [
    '### Backtest Rules vs Baselines (Test Period: 2015–2025, 5 bps Cost, 0% Cash)',
    '',
    stratLines,
    '',
    `### Claim Parser Evaluation (${summary.generatedFrom.totalClaims} Labelled Claims)`,
    '',
    parserLines,
    '',
    `### Red-Flag Detector Evaluation (${summary.generatedFrom.totalClaims} Labelled Claims)`,
    '',
    rfLines,
  ].join('\n');
}

export function runFullEvaluation(rootDir = process.cwd()): EvaluationSummary {
  const pricesPath = path.resolve(rootDir, 'data/prices.csv');
  const claimsPath = path.resolve(rootDir, 'data/claims_labeled.csv');
  const resultsDir = path.resolve(rootDir, 'results');

  if (!fs.existsSync(pricesPath)) {
    throw new Error(`Missing required real market dataset at ${pricesPath}`);
  }
  if (!fs.existsSync(claimsPath)) {
    throw new Error(`Missing labelled claims file at ${claimsPath}`);
  }

  fs.mkdirSync(resultsDir, { recursive: true });

  const dataset = parsePricesCsv(fs.readFileSync(pricesPath, 'utf8'), false);
  const claimsRaw = parseCsvRecords(fs.readFileSync(claimsPath, 'utf8'));

  // 1. Backtest representative rules on Test Period (2015-2025) at 5 bps
  const benchmarkConfigs: Array<{ name: string; rule: StrategyRule }> = [
    {
      name: 'SPY 200-day SMA Trend',
      rule: { ruleType: 'trend', assets: ['SPY'], params: { smaWindow: 200 } },
    },
    {
      name: 'QQQ 200-day SMA Trend',
      rule: { ruleType: 'trend', assets: ['QQQ'], params: { smaWindow: 200 } },
    },
    {
      name: 'Monthly Rebalance (SPY/AGG/GLD)',
      rule: { ruleType: 'rebalance', assets: ['SPY', 'AGG', 'GLD'], params: {} },
    },
    {
      name: 'Monthly Rebalance (All 6 ETFs)',
      rule: {
        ruleType: 'rebalance',
        assets: ['SPY', 'QQQ', 'AGG', 'GLD', 'EFA', 'VNQ'],
        params: {},
      },
    },
    {
      name: 'Fixed Mix 60/40 (SPY/AGG)',
      rule: { ruleType: 'fixed_mix', assets: ['SPY', 'AGG'], params: { weights: { SPY: 0.6, AGG: 0.4 } } },
    },
  ];

  const strategies: StrategyEvalRow[] = benchmarkConfigs.map((cfg) => {
    const rep = runBacktest(dataset, cfg.rule, { period: 'test', costBps: 5 });
    const m = rep.strategy.metrics;
    return {
      name: cfg.name,
      ruleType: cfg.rule.ruleType,
      assets: cfg.rule.assets,
      cagrPct: round1(m.cagr * 100),
      totalReturnPct: round1(m.totalReturn * 100),
      volatilityPct: round1(m.annualizedVolatility * 100),
      sharpe: round2(m.sharpeRatio),
      maxDrawdownPct: round1(m.maxDrawdown * 100),
      trades: m.trades,
      spyCagrPct: round1(rep.baselines.spy.metrics.cagr * 100),
      eqCagrPct: round1(rep.baselines.equalWeight.metrics.cagr * 100),
      sixtyFortyCagrPct: round1(rep.baselines.sixtyForty.metrics.cagr * 100),
      spyRollingWinRatePct: round1(rep.stressTest.vsSpy.winRate * 100),
      medianDiffVsSpyPct: round1(rep.stressTest.vsSpy.medianDiff * 100),
      worstWindowDrawdownPct: round1(rep.stressTest.worstWindowDrawdown * 100),
      verdict: rep.verdict.verdict,
      loweredDrawdownButLoweredReturn: rep.verdict.loweredDrawdownButLoweredReturn,
    };
  });

  // 2. Parser & Red-Flag evaluations on data/claims_labeled.csv
  let kwTestableCorrect = 0;
  let kwRuleCorrect = 0;
  let naiveTestableCorrect = 0;
  let naiveRuleCorrect = 0;

  const rfRulePairs: Array<{ expected: boolean; predicted: boolean }> = [];
  const rfNaivePairs: Array<{ expected: boolean; predicted: boolean }> = [];

  for (const row of claimsRaw) {
    const text = row.text ?? '';
    const expectedTestable = (row.testable ?? '').toLowerCase() === 'true';
    const expectedRule = (row.ruleType ?? '').trim() || null;
    const expectedRedFlag = (row.redFlag ?? '').toLowerCase() === 'true';

    const kw = parseClaimWithKeywords(text);
    if (kw.parsed.testable === expectedTestable) kwTestableCorrect++;
    if (kw.parsed.ruleType === expectedRule) kwRuleCorrect++;

    const nv = naiveParserBaseline(text);
    if (nv.testable === expectedTestable) naiveTestableCorrect++;
    if (nv.ruleType === expectedRule) naiveRuleCorrect++;

    const predictedRf = detectRedFlags(text).length > 0;
    const predictedNaiveRf = naiveRedFlagBaseline(text);
    rfRulePairs.push({ expected: expectedRedFlag, predicted: predictedRf });
    rfNaivePairs.push({ expected: expectedRedFlag, predicted: predictedNaiveRf });
  }

  const totalClaims = claimsRaw.length;

  // Check optional cached Gemini evaluation output
  const geminiCachePath = path.resolve(resultsDir, 'parser_gemini_cached.json');
  let geminiCached: EvaluationSummary['parser']['geminiCached'] = {
    status: 'Gemini not run',
    testableAccuracyPct: null,
    ruleTypeAccuracyPct: null,
  };
  if (fs.existsSync(geminiCachePath)) {
    try {
      const cached = JSON.parse(fs.readFileSync(geminiCachePath, 'utf8')) as {
        testableAccuracyPct?: number;
        ruleTypeAccuracyPct?: number;
        status?: string;
      };
      geminiCached = {
        status: cached.status ?? 'Cached run loaded',
        testableAccuracyPct:
          typeof cached.testableAccuracyPct === 'number' ? round1(cached.testableAccuracyPct) : null,
        ruleTypeAccuracyPct:
          typeof cached.ruleTypeAccuracyPct === 'number' ? round1(cached.ruleTypeAccuracyPct) : null,
      };
    } catch {
      geminiCached = {
        status: 'Gemini not run',
        testableAccuracyPct: null,
        ruleTypeAccuracyPct: null,
      };
    }
  }

  const summary: EvaluationSummary = {
    generatedFrom: {
      pricesFile: 'data/prices.csv',
      claimsFile: 'data/claims_labeled.csv',
      period: '2015-01-01 to 2025-12-31 (Test)',
      costBps: 5,
      cashRatePct: 0,
      totalClaims,
    },
    strategies,
    parser: {
      keyword: {
        testableAccuracyPct: round1((kwTestableCorrect / totalClaims) * 100),
        ruleTypeAccuracyPct: round1((kwRuleCorrect / totalClaims) * 100),
        correctTestable: kwTestableCorrect,
        correctRuleType: kwRuleCorrect,
        total: totalClaims,
      },
      naiveBaseline: {
        description: 'Marks "trend" if word "average" appears, else untestable',
        testableAccuracyPct: round1((naiveTestableCorrect / totalClaims) * 100),
        ruleTypeAccuracyPct: round1((naiveRuleCorrect / totalClaims) * 100),
        correctTestable: naiveTestableCorrect,
        correctRuleType: naiveRuleCorrect,
        total: totalClaims,
      },
      geminiCached,
    },
    redFlags: {
      ruleBased: computeClassification(rfRulePairs),
      naiveBaseline: {
        description: 'Flags claim only if the word "guaranteed" appears',
        ...computeClassification(rfNaivePairs),
      },
    },
  };

  // Write deterministic JSON files into results/
  fs.writeFileSync(
    path.resolve(resultsDir, 'backtest_evaluation.json'),
    `${JSON.stringify({ generatedFrom: summary.generatedFrom, strategies: summary.strategies }, null, 2)}\n`,
    'utf8',
  );
  fs.writeFileSync(
    path.resolve(resultsDir, 'parser_evaluation.json'),
    `${JSON.stringify(summary.parser, null, 2)}\n`,
    'utf8',
  );
  fs.writeFileSync(
    path.resolve(resultsDir, 'redflags_evaluation.json'),
    `${JSON.stringify(summary.redFlags, null, 2)}\n`,
    'utf8',
  );
  fs.writeFileSync(
    path.resolve(resultsDir, 'summary.json'),
    `${JSON.stringify(summary, null, 2)}\n`,
    'utf8',
  );

  // Sync README.md evaluation block if markers exist
  const readmePath = path.resolve(rootDir, 'README.md');
  if (fs.existsSync(readmePath)) {
    const readme = fs.readFileSync(readmePath, 'utf8');
    const startMarker = '<!-- EVAL_RESULTS_START -->';
    const endMarker = '<!-- EVAL_RESULTS_END -->';
    const startIdx = readme.indexOf(startMarker);
    const endIdx = readme.indexOf(endMarker);
    if (startIdx !== -1 && endIdx !== -1 && endIdx > startIdx) {
      const block = `${startMarker}\n${buildReadmeEvalMarkdown(summary)}\n${endMarker}`;
      const updated = `${readme.slice(0, startIdx)}${block}${readme.slice(endIdx + endMarker.length)}`;
      fs.writeFileSync(readmePath, updated, 'utf8');
    }
  }

  return summary;
}

// Run when invoked directly via CLI (`tsx scripts/evaluate.ts`)
const currentFile = fileURLToPath(import.meta.url);
if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(currentFile)) {
  const summary = runFullEvaluation(process.cwd());
  console.log('\n=== Hype Check Deterministic Evaluation Complete ===\n');
  console.log(buildReadmeEvalMarkdown(summary));
  console.log('\nSaved JSON outputs to results/summary.json and individual result files.');
}
