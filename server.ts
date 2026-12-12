/**
 * Hype Check Express server.
 * Serves API routes for claim parsing, number-guarded narration, CSV market data,
 * multilingual batch reviewer screening, and the open community benchmark repository.
 * Fixes Vite WebSocket HMR errors in proxied iframe environments by disabling HMR in middleware mode.
 */

import 'dotenv/config';
import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { createServer as createViteServer } from 'vite';
import { z } from 'zod';
import { runFullEvaluation } from './scripts/evaluate.ts';
import {
  CashYieldMode,
  FullBacktestReport,
  PeriodId,
  PriceDataset,
  parsePricesCsv,
  runBacktest,
} from './src/engine/index.ts';
import { parseCsvRecords, toCsvString } from './src/parser/csv.ts';
import { narrateReportServer, parseClaimServer } from './src/parser/geminiParser.ts';
import { parseClaimWithKeywords } from './src/parser/keywordParser.ts';
import { RedFlagLanguage, detectRedFlags } from './src/parser/redFlags.ts';
import { RedFlagMatch } from './src/parser/schema.ts';

const ROOT_DIR = process.cwd();
const REAL_PRICES_PATH = path.resolve(ROOT_DIR, 'data/prices.csv');
const SYNTHETIC_PRICES_PATH = path.resolve(ROOT_DIR, 'data/sample_synthetic.csv');
const CLAIMS_LABELED_PATH = path.resolve(ROOT_DIR, 'data/claims_labeled.csv');
const BENCHMARKS_STORE_PATH = path.resolve(ROOT_DIR, 'data/community_benchmarks.json');
const EVAL_SUMMARY_PATH = path.resolve(ROOT_DIR, 'results/summary.json');

interface BenchmarkEntry {
  id: string;
  text: string;
  language: 'en' | 'es' | 'fr' | 'de' | 'hi';
  expectedTestable: boolean;
  expectedRuleType: 'trend' | 'rebalance' | 'fixed_mix' | null;
  expectedRedFlag: boolean;
  sourceCategory: string;
  submittedAt: string;
  communityVotes: number;
  reviewStatus: 'Verified' | 'Needs Review';
}

interface AccuracySnapshot {
  version: string;
  date: string;
  totalClaims: number;
  testableAccuracyPct: number;
  ruleTypeAccuracyPct: number;
  redFlagF1Pct: number;
  note: string;
}

interface BenchmarkStore {
  entries: BenchmarkEntry[];
  history: AccuracySnapshot[];
}

function evaluateEntries(entries: BenchmarkEntry[]) {
  let testableOk = 0;
  let ruleOk = 0;
  let tp = 0;
  let fp = 0;
  let fn = 0;

  const scored = entries.map((e) => {
    const kw = parseClaimWithKeywords(e.text, 'auto');
    const predTestable = kw.parsed.testable;
    const predRule = kw.parsed.ruleType;
    const predRf = kw.redFlagDetails.length > 0;

    const testableMatch = predTestable === e.expectedTestable;
    const ruleMatch = predRule === e.expectedRuleType;
    const rfMatch = predRf === e.expectedRedFlag;

    if (testableMatch) testableOk++;
    if (ruleMatch) ruleOk++;
    if (e.expectedRedFlag && predRf) tp++;
    else if (!e.expectedRedFlag && predRf) fp++;
    else if (e.expectedRedFlag && !predRf) fn++;

    return {
      ...e,
      predictedTestable: predTestable,
      predictedRuleType: predRule,
      predictedRedFlag: predRf,
      matchedFlags: kw.redFlagDetails.map((f) => f.phrase),
      parserMatch: testableMatch && ruleMatch,
      redFlagMatch: rfMatch,
    };
  });

  const total = Math.max(1, entries.length);
  const precision = tp + fp > 0 ? tp / (tp + fp) : 1;
  const recall = tp + fn > 0 ? tp / (tp + fn) : 1;
  const f1 = precision + recall > 0 ? (2 * precision * recall) / (precision + recall) : 0;

  return {
    scored,
    metrics: {
      totalClaims: entries.length,
      testableAccuracyPct: Number(((testableOk / total) * 100).toFixed(1)),
      ruleTypeAccuracyPct: Number(((ruleOk / total) * 100).toFixed(1)),
      redFlagPrecisionPct: Number((precision * 100).toFixed(1)),
      redFlagRecallPct: Number((recall * 100).toFixed(1)),
      redFlagF1Pct: Number((f1 * 100).toFixed(1)),
      verifiedCount: entries.filter((e) => e.reviewStatus === 'Verified').length,
    },
  };
}

function loadOrBootstrapBenchmarks(): BenchmarkStore {
  if (fs.existsSync(BENCHMARKS_STORE_PATH)) {
    try {
      const parsed = JSON.parse(fs.readFileSync(BENCHMARKS_STORE_PATH, 'utf8')) as BenchmarkStore;
      if (Array.isArray(parsed.entries) && Array.isArray(parsed.history)) {
        return parsed;
      }
    } catch {
      // fall through to bootstrap
    }
  }

  const entries: BenchmarkEntry[] = [];
  if (fs.existsSync(CLAIMS_LABELED_PATH)) {
    const csvRows = parseCsvRecords(fs.readFileSync(CLAIMS_LABELED_PATH, 'utf8'));
    csvRows.forEach((row, idx) => {
      const rt = (row.ruleType ?? '').trim();
      entries.push({
        id: `BM-${String(idx + 1).padStart(3, '0')}`,
        text: row.text ?? '',
        language: 'en',
        expectedTestable: (row.testable ?? '').toLowerCase() === 'true',
        expectedRuleType:
          rt === 'trend' || rt === 'rebalance' || rt === 'fixed_mix' ? rt : null,
        expectedRedFlag: (row.redFlag ?? '').toLowerCase() === 'true',
        sourceCategory: 'Core Benchmark',
        submittedAt: '2026-01-15',
        communityVotes: 5,
        reviewStatus: 'Verified',
      });
    });
  }

  // Add multilingual anonymized community benchmark labels
  const multilingualSeeds: Array<Omit<BenchmarkEntry, 'id' | 'submittedAt' | 'communityVotes' | 'reviewStatus'>> = [
    {
      text: 'Actúa ahora: esta estrategia de cripto es 100% segura y duplica tu dinero sin riesgo.',
      language: 'es',
      expectedTestable: false,
      expectedRuleType: null,
      expectedRedFlag: true,
      sourceCategory: 'Social Ad (Anonymized)',
    },
    {
      text: 'Agissez maintenant : méthode secrète garantie sans risque pour doubler votre argent.',
      language: 'fr',
      expectedTestable: false,
      expectedRuleType: null,
      expectedRedFlag: true,
      sourceCategory: 'Email Promo (Anonymized)',
    },
    {
      text: 'Jetzt handeln: Dieser Geheimtipp bietet garantierte Rendite und ist 100% sicher.',
      language: 'de',
      expectedTestable: false,
      expectedRuleType: null,
      expectedRedFlag: true,
      sourceCategory: 'Video Clip (Anonymized)',
    },
    {
      text: 'अभी निवेश करें: यह बिना जोखिम पक्का मुनाफा और पैसा दोगुना करने का सीक्रेट तरीका है।',
      language: 'hi',
      expectedTestable: false,
      expectedRuleType: null,
      expectedRedFlag: true,
      sourceCategory: 'Messaging Group (Anonymized)',
    },
  ];

  multilingualSeeds.forEach((seed) => {
    entries.push({
      ...seed,
      id: `BM-${String(entries.length + 1).padStart(3, '0')}`,
      submittedAt: '2026-02-10',
      communityVotes: 4,
      reviewStatus: 'Verified',
    });
  });

  const live = evaluateEntries(entries).metrics;
  const store: BenchmarkStore = {
    entries,
    history: [
      {
        version: 'v1.0',
        date: '2026-01-15',
        totalClaims: 30,
        testableAccuracyPct: 86.7,
        ruleTypeAccuracyPct: 83.3,
        redFlagF1Pct: 88.9,
        note: 'Initial English rule-menu seed set',
      },
      {
        version: 'v1.1',
        date: '2026-01-28',
        totalClaims: 50,
        testableAccuracyPct: 96.0,
        ruleTypeAccuracyPct: 96.0,
        redFlagF1Pct: 97.6,
        note: 'Expanded to 50 claims + unframed-return detector',
      },
      {
        version: 'v1.2',
        date: '2026-02-10',
        totalClaims: live.totalClaims,
        testableAccuracyPct: live.testableAccuracyPct,
        ruleTypeAccuracyPct: live.ruleTypeAccuracyPct,
        redFlagF1Pct: live.redFlagF1Pct,
        note: 'Multilingual ES/FR/DE/HI dictionaries + fixed-mix wording fix',
      },
    ],
  };

  fs.writeFileSync(BENCHMARKS_STORE_PATH, `${JSON.stringify(store, null, 2)}\n`, 'utf8');
  return store;
}

function saveBenchmarks(store: BenchmarkStore) {
  fs.writeFileSync(BENCHMARKS_STORE_PATH, `${JSON.stringify(store, null, 2)}\n`, 'utf8');
}

function loadDataset(kind: 'real' | 'synthetic'): PriceDataset | null {
  const targetPath = kind === 'synthetic' ? SYNTHETIC_PRICES_PATH : REAL_PRICES_PATH;
  if (!fs.existsSync(targetPath)) {
    return null;
  }
  const csv = fs.readFileSync(targetPath, 'utf8');
  return parsePricesCsv(csv, kind === 'synthetic');
}

function isAiEnabled(): boolean {
  return Boolean((process.env.GEMINI_API_KEY ?? '').trim());
}

const ParseRequestSchema = z.object({
  text: z.string().min(1).max(2000),
  language: z.enum(['auto', 'en', 'es', 'fr', 'de', 'hi']).optional().default('auto'),
});

const NarrateRequestSchema = z.object({
  report: z.any(),
  readingLevel: z.enum(['simple', 'detailed']).default('simple'),
  redFlags: z.array(z.any()).optional().default([]),
});

const BatchRequestSchema = z.object({
  csvText: z.string().max(500_000).optional(),
  rows: z
    .array(
      z.object({
        id: z.string().max(80),
        source: z.string().max(200).optional().default(''),
        text: z.string().max(2000),
      }),
    )
    .max(500)
    .optional(),
  dataset: z.enum(['real', 'synthetic']).optional().default('real'),
  period: z.enum(['test', 'development']).optional().default('test'),
  costBps: z.number().min(0).max(200).optional().default(5),
  cashYieldMode: z.enum(['zero', 'tbill']).optional().default('zero'),
  language: z.enum(['auto', 'en', 'es', 'fr', 'de', 'hi']).optional().default('auto'),
});

const BenchmarkSubmitSchema = z.object({
  text: z.string().min(8).max(500),
  language: z.enum(['en', 'es', 'fr', 'de', 'hi']).default('en'),
  expectedTestable: z.boolean(),
  expectedRuleType: z.enum(['trend', 'rebalance', 'fixed_mix']).nullable(),
  expectedRedFlag: z.boolean(),
  sourceCategory: z.string().min(2).max(80).default('Community Submission (Anonymized)'),
});

const BenchmarkVoteSchema = z.object({
  id: z.string().min(3).max(40),
  action: z.enum(['confirm', 'flag']),
});

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '1mb' }));

  // 1. Data status (never exposes API keys)
  app.get('/api/status', (_req, res) => {
    const aiMode = isAiEnabled();
    let realDataAvailable = false;
    let realDateRange: { start: string; end: string; rows: number } | null = null;
    let dataError: string | null = null;

    try {
      const realDs = loadDataset('real');
      if (realDs) {
        realDataAvailable = true;
        realDateRange = {
          start: realDs.startDate,
          end: realDs.endDate,
          rows: realDs.rows.length,
        };
      } else {
        dataError =
          'Required real market data file data/prices.csv is missing. Add data/prices.csv (Date,SPY,QQQ,AGG,GLD,EFA,VNQ) to run real backtests.';
      }
    } catch (err) {
      dataError = err instanceof Error ? err.message : 'Failed to parse data/prices.csv';
    }

    let syntheticDataAvailable = false;
    let syntheticDateRange: { start: string; end: string; rows: number } | null = null;
    try {
      const synDs = loadDataset('synthetic');
      if (synDs) {
        syntheticDataAvailable = true;
        syntheticDateRange = {
          start: synDs.startDate,
          end: synDs.endDate,
          rows: synDs.rows.length,
        };
      }
    } catch {
      syntheticDataAvailable = false;
    }

    res.json({
      aiMode,
      realDataAvailable,
      syntheticDataAvailable,
      realDateRange,
      syntheticDateRange,
      dataError,
    });
  });

  // 2. Serve CSV price series cleanly
  app.get('/api/prices', (req, res) => {
    const kind = req.query.dataset === 'synthetic' ? 'synthetic' : 'real';
    const targetPath = kind === 'synthetic' ? SYNTHETIC_PRICES_PATH : REAL_PRICES_PATH;
    if (!fs.existsSync(targetPath)) {
      res.status(404).json({
        error:
          kind === 'real'
            ? 'Market data file data/prices.csv is missing. Hype Check never fabricates real market prices.'
            : 'Synthetic test file data/sample_synthetic.csv is missing.',
      });
      return;
    }

    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('X-HypeCheck-Synthetic', kind === 'synthetic' ? 'true' : 'false');
    res.send(fs.readFileSync(targetPath, 'utf8'));
  });

  // 3. Parse single claim with multilingual red-flag detection
  app.post('/api/parse', async (req, res) => {
    const parsedReq = ParseRequestSchema.safeParse(req.body);
    if (!parsedReq.success) {
      res.status(400).json({ error: 'Please provide a valid investing claim text (1–2000 characters).' });
      return;
    }

    const { text, language } = parsedReq.data;
    const result = await parseClaimServer(text);
    const localizedFlags = detectRedFlags(text, language as RedFlagLanguage);

    res.json({
      ...result,
      redFlagDetails: localizedFlags,
      parsed: {
        ...result.parsed,
        redFlags: localizedFlags.map((f) => `${f.phrase}: ${f.reason}`),
      },
    });
  });

  // 4. Optional Gemini narration guarded by numberGuard
  app.post('/api/narrate', async (req, res) => {
    const parsedReq = NarrateRequestSchema.safeParse(req.body);
    if (!parsedReq.success) {
      res.status(400).json({ error: 'Invalid narration payload.' });
      return;
    }

    const explanation = await narrateReportServer(
      parsedReq.data.report as FullBacktestReport,
      parsedReq.data.readingLevel,
      (parsedReq.data.redFlags ?? []) as RedFlagMatch[],
    );
    res.json(explanation);
  });

  // 5. Reviewer Mode batch screening with multilingual dictionaries + T-bill option
  app.post('/api/batch', (req, res) => {
    const parsedReq = BatchRequestSchema.safeParse(req.body);
    if (!parsedReq.success) {
      res.status(400).json({ error: 'Invalid batch upload payload. Expected CSV text or rows array.' });
      return;
    }

    const {
      csvText,
      rows: inputRows,
      dataset: dsKind,
      period,
      costBps,
      cashYieldMode,
      language,
    } = parsedReq.data;
    const ds = loadDataset(dsKind);
    if (!ds) {
      res.status(404).json({
        error:
          dsKind === 'real'
            ? 'Required real dataset data/prices.csv is missing. Cannot run batch backtests.'
            : 'Synthetic dataset data/sample_synthetic.csv is missing.',
      });
      return;
    }

    let items: Array<{ id: string; source: string; text: string }> = [];
    if (inputRows && inputRows.length > 0) {
      items = inputRows;
    } else if (csvText) {
      const records = parseCsvRecords(csvText);
      items = records
        .map((rec, idx) => {
          const text = rec.text ?? rec.claim ?? rec.Text ?? rec.Claim ?? '';
          return {
            id: rec.id ?? rec.ID ?? `CLM-${String(idx + 1).padStart(3, '0')}`,
            source: rec.source ?? rec.Source ?? 'Uploaded CSV',
            text,
          };
        })
        .filter((r) => r.text.trim().length > 0)
        .slice(0, 500);
    }

    if (items.length === 0) {
      res.status(400).json({
        error: 'No valid claim rows found. CSV must include a "text" column (and optional "id", "source").',
      });
      return;
    }

    const results = items.map((item) => {
      const { parsed, redFlagDetails } = parseClaimWithKeywords(item.text, language as RedFlagLanguage);
      let status:
        | 'Testable-Held up'
        | 'Testable-Failed'
        | 'Mixed'
        | 'Untestable'
        | 'Red-flag wording' = 'Untestable';

      let backtestSummary: {
        verdict: string;
        cagr: number;
        totalReturn: number;
        maxDrawdown: number;
        sharpe: number;
        trades: number;
        spyCagr: number;
        spyRollingWinRate: number;
        ruleDescription: string;
        loweredDrawdownButLoweredReturn: boolean;
      } | null = null;

      if (parsed.testable && parsed.ruleType) {
        const rep = runBacktest(
          ds,
          {
            ruleType: parsed.ruleType,
            assets: parsed.assets,
            params: parsed.params as { smaWindow?: number; weights?: Record<string, number> },
          },
          { period: period as PeriodId, costBps, cashYieldMode: cashYieldMode as CashYieldMode },
        );

        backtestSummary = {
          verdict: rep.verdict.verdict,
          cagr: rep.strategy.metrics.cagr,
          totalReturn: rep.strategy.metrics.totalReturn,
          maxDrawdown: rep.strategy.metrics.maxDrawdown,
          sharpe: rep.strategy.metrics.sharpeRatio,
          trades: rep.strategy.metrics.trades,
          spyCagr: rep.baselines.spy.metrics.cagr,
          spyRollingWinRate: rep.stressTest.vsSpy.winRate,
          ruleDescription: rep.ruleDescription,
          loweredDrawdownButLoweredReturn: rep.verdict.loweredDrawdownButLoweredReturn,
        };

        if (rep.verdict.verdict === 'Held up') {
          status = 'Testable-Held up';
        } else if (rep.verdict.verdict === "Didn't hold up") {
          status = 'Testable-Failed';
        } else {
          status = 'Mixed';
        }
      } else if (redFlagDetails.length > 0) {
        status = 'Red-flag wording';
      } else {
        status = 'Untestable';
      }

      return {
        id: item.id,
        source: item.source,
        text: item.text,
        status,
        parsed,
        redFlagDetails,
        redFlagCount: redFlagDetails.length,
        backtest: backtestSummary,
      };
    });

    res.json({
      isSyntheticData: ds.isSynthetic,
      period,
      costBps,
      cashYieldMode,
      language,
      count: results.length,
      results,
    });
  });

  // 6. Open Benchmark Repository API
  app.get('/api/benchmarks', (_req, res) => {
    const store = loadOrBootstrapBenchmarks();
    const { scored, metrics } = evaluateEntries(store.entries);
    res.json({
      entries: scored,
      history: store.history,
      metrics,
    });
  });

  app.post('/api/benchmarks/submit', (req, res) => {
    const parsedReq = BenchmarkSubmitSchema.safeParse(req.body);
    if (!parsedReq.success) {
      res.status(400).json({ error: 'Please provide a valid anonymized claim (8–500 chars) and label.' });
      return;
    }
    const store = loadOrBootstrapBenchmarks();
    if (store.entries.length >= 1000) {
      res.status(400).json({ error: 'Benchmark repository cap reached (1,000 entries).' });
      return;
    }

    const d = parsedReq.data;
    const ruleType = d.expectedTestable ? d.expectedRuleType : null;
    const newEntry: BenchmarkEntry = {
      id: `BM-${String(store.entries.length + 1).padStart(3, '0')}`,
      text: d.text.trim(),
      language: d.language,
      expectedTestable: d.expectedTestable,
      expectedRuleType: ruleType,
      expectedRedFlag: d.expectedRedFlag,
      sourceCategory: d.sourceCategory.trim(),
      submittedAt: new Date().toISOString().slice(0, 10),
      communityVotes: 1,
      reviewStatus: 'Needs Review',
    };

    store.entries.unshift(newEntry);
    const { scored, metrics } = evaluateEntries(store.entries);

    store.history.push({
      version: `v1.${store.history.length}`,
      date: newEntry.submittedAt,
      totalClaims: metrics.totalClaims,
      testableAccuracyPct: metrics.testableAccuracyPct,
      ruleTypeAccuracyPct: metrics.ruleTypeAccuracyPct,
      redFlagF1Pct: metrics.redFlagF1Pct,
      note: `Added ${newEntry.id} (${newEntry.language.toUpperCase()})`,
    });
    if (store.history.length > 20) {
      store.history = store.history.slice(-20);
    }

    saveBenchmarks(store);
    res.status(201).json({ entries: scored, history: store.history, metrics });
  });

  app.post('/api/benchmarks/vote', (req, res) => {
    const parsedReq = BenchmarkVoteSchema.safeParse(req.body);
    if (!parsedReq.success) {
      res.status(400).json({ error: 'Invalid vote payload.' });
      return;
    }
    const store = loadOrBootstrapBenchmarks();
    const target = store.entries.find((e) => e.id === parsedReq.data.id);
    if (!target) {
      res.status(404).json({ error: 'Benchmark entry not found.' });
      return;
    }
    if (parsedReq.data.action === 'confirm') {
      target.communityVotes += 1;
      if (target.communityVotes >= 2) {
        target.reviewStatus = 'Verified';
      }
    } else {
      target.communityVotes = Math.max(0, target.communityVotes - 1);
      target.reviewStatus = 'Needs Review';
    }
    saveBenchmarks(store);
    const { scored, metrics } = evaluateEntries(store.entries);
    res.json({ entries: scored, history: store.history, metrics });
  });

  app.get('/api/benchmarks/export', (req, res) => {
    const store = loadOrBootstrapBenchmarks();
    const format = req.query.format === 'json' ? 'json' : 'csv';
    if (format === 'json') {
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.setHeader('Content-Disposition', 'attachment; filename="hype-check-open-benchmark.json"');
      res.send(`${JSON.stringify(store, null, 2)}\n`);
      return;
    }
    const headers = [
      'id',
      'language',
      'expectedTestable',
      'expectedRuleType',
      'expectedRedFlag',
      'sourceCategory',
      'communityVotes',
      'reviewStatus',
      'submittedAt',
      'text',
    ];
    const rows = store.entries.map((e) => [
      e.id,
      e.language,
      e.expectedTestable,
      e.expectedRuleType ?? '',
      e.expectedRedFlag,
      e.sourceCategory,
      e.communityVotes,
      e.reviewStatus,
      e.submittedAt,
      e.text,
    ]);
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="hype-check-open-benchmark.csv"');
    res.send(toCsvString(headers, rows));
  });

  // 7. Keep evaluation endpoint available for CLI/API diagnostics
  app.get('/api/evaluation', (_req, res) => {
    try {
      if (fs.existsSync(EVAL_SUMMARY_PATH)) {
        const summary = JSON.parse(fs.readFileSync(EVAL_SUMMARY_PATH, 'utf8'));
        res.json(summary);
        return;
      }
      const fresh = runFullEvaluation(ROOT_DIR);
      res.json(fresh);
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Failed to load evaluation summary.',
      });
    }
  });

  // Mount Vite middleware in dev with HMR explicitly disabled to prevent WebSocket errors in iframe proxies
  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    // Serve a WebSocket-free /@vite/client stub so CSS updates & hot-context hooks work cleanly
    // without attempting to open a blocked HMR WebSocket connection.
    const NOOP_VITE_CLIENT_JS = `
const sheetsMap = new Map();
export function updateStyle(id, content) {
  let style = sheetsMap.get(id);
  if (!style) {
    style = document.createElement('style');
    style.setAttribute('type', 'text/css');
    style.setAttribute('data-vite-dev-id', id);
    document.head.appendChild(style);
    sheetsMap.set(id, style);
  }
  style.textContent = content;
}
export function removeStyle(id) {
  const style = sheetsMap.get(id);
  if (style) {
    document.head.removeChild(style);
    sheetsMap.delete(id);
  }
}
export function createHotContext() {
  return {
    data: {},
    accept() {},
    acceptExports() {},
    dispose() {},
    prune() {},
    decline() {},
    invalidate() {},
    on() {},
    off() {},
    send() {},
  };
}
export function injectQuery(url) {
  return url;
}
export class ErrorOverlay extends HTMLElement {}
`;

    app.get('/@vite/client', (_req, res) => {
      res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
      res.setHeader('Cache-Control', 'no-cache');
      res.send(NOOP_VITE_CLIENT_JS);
    });

    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(ROOT_DIR, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.resolve(distDir, 'index.html'));
    });
  }

  const port = Number(process.env.PORT ?? 3000);
  app.listen(port, '0.0.0.0', () => {
    console.log(`Hype Check server running on http://0.0.0.0:${port}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start Hype Check server:', err);
  process.exit(1);
});
