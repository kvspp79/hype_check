/**
 * Server-side optional Gemini parser & number-guarded narrator.
 * NEVER import this module in client-side browser code!
 * Reads GEMINI_API_KEY strictly from process.env on the server.
 */

import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import { FullBacktestReport } from '../engine/backtest.ts';
import { formatPct } from '../engine/metrics.ts';
import { verifyNarrationNumbers } from '../explain/numberGuard.ts';
import { ReadingLevel, StructuredExplanation, buildTemplateExplanation } from '../explain/template.ts';
import { parseClaimWithKeywords } from './keywordParser.ts';
import { detectRedFlags } from './redFlags.ts';
import { ClaimParseResponse, RedFlagMatch, sanitizeParsedClaim } from './schema.ts';

// Use gemini-4-hydrogen (fast, structured JSON, free-tier compatible).
// Note: Gemini 4 models reject legacy temperature/topP/topK params; we use
// seed: 0 + ThinkingLevel.LOW for deterministic structured extraction.
const GEMINI_MODEL = 'gemini-4-hydrogen';

function createClient(apiKey: string): GoogleGenAI {
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

const PARSER_RESPONSE_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    testable: { type: Type.BOOLEAN },
    ruleType: {
      type: Type.STRING,
      nullable: true,
      enum: ['trend', 'rebalance', 'fixed_mix'],
    },
    assets: {
      type: Type.ARRAY,
      items: { type: Type.STRING },
    },
    params: {
      type: Type.OBJECT,
      properties: {
        smaWindow: { type: Type.NUMBER, nullable: true },
        weights: {
          type: Type.OBJECT,
          nullable: true,
          properties: {
            SPY: { type: Type.NUMBER, nullable: true },
            QQQ: { type: Type.NUMBER, nullable: true },
            AGG: { type: Type.NUMBER, nullable: true },
            GLD: { type: Type.NUMBER, nullable: true },
            EFA: { type: Type.NUMBER, nullable: true },
            VNQ: { type: Type.NUMBER, nullable: true },
          },
        },
      },
    },
    quotedReturnClaim: { type: Type.STRING, nullable: true },
    timeframeStated: { type: Type.BOOLEAN },
    redFlags: {
      type: Type.ARRAY,
      items: { type: Type.STRING },
    },
    untestableReason: { type: Type.STRING, nullable: true },
    confidence: {
      type: Type.STRING,
      enum: ['low', 'medium', 'high'],
    },
  },
  required: [
    'testable',
    'ruleType',
    'assets',
    'params',
    'quotedReturnClaim',
    'timeframeStated',
    'redFlags',
    'untestableReason',
    'confidence',
  ],
};

/**
 * Parse a claim using Gemini structured JSON output when GEMINI_API_KEY is available.
 * On any API failure, timeout, or invalid JSON/schema, silently falls back to the deterministic keyword parser.
 */
export async function parseClaimServer(
  claimText: string,
  apiKey?: string,
): Promise<ClaimParseResponse> {
  const offline = parseClaimWithKeywords(claimText);
  const key = (apiKey ?? process.env.GEMINI_API_KEY ?? '').trim();

  if (!key || !claimText.trim()) {
    return {
      parsed: offline.parsed,
      redFlagDetails: offline.redFlagDetails,
      parserUsed: 'keyword',
      fallbackTriggered: false,
    };
  }

  try {
    const ai = createClient(key);
    const systemPrompt = [
      'You are a strict financial claim parser for an educational backtesting app called Hype Check.',
      'Your ONLY job is to map the user claim into JSON matching the schema. NEVER compute returns or give advice.',
      'Allowed ETFs ONLY: SPY, QQQ, AGG, GLD, EFA, VNQ.',
      'Allowed ruleType values ONLY:',
      '1. "trend": hold a single chosen ETF when price is above its N-day simple moving average, else cash (params.smaWindow default 200).',
      '2. "rebalance": monthly rebalance to equal weights across 2+ chosen ETFs.',
      '3. "fixed_mix": fixed percentage weights across 2+ chosen ETFs rebalanced monthly (params.weights as decimals summing to 1.0, e.g. {"SPY": 0.6, "AGG": 0.4}).',
      'CRITICAL: Return testable=false and ruleType=null for ANYTHING outside the 3 rules or 6 ETFs (including individual stocks, stock tips, price targets, "will double", crypto/Bitcoin/Dogecoin, options, forex, futures, day trading, private funds, physical gold bars).',
    ].join('\n');

    const response = await ai.models.generateContent({
      model: GEMINI_MODEL,
      contents: `Parse this investing claim into the JSON schema:\n\n"""${claimText.slice(0, 1200)}"""`,
      config: {
        systemInstruction: systemPrompt,
        responseMimeType: 'application/json',
        responseSchema: PARSER_RESPONSE_SCHEMA,
        seed: 0,
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
      },
    });

    const rawText = response.text;
    if (!rawText) {
      throw new Error('Empty Gemini response');
    }

    const jsonObj = JSON.parse(rawText);
    // Clean null entries inside params / params.weights before Zod validation
    if (jsonObj && typeof jsonObj === 'object' && jsonObj.params && typeof jsonObj.params === 'object') {
      if (jsonObj.params.smaWindow === null) delete jsonObj.params.smaWindow;
      if (jsonObj.params.weights === null) {
        delete jsonObj.params.weights;
      } else if (jsonObj.params.weights && typeof jsonObj.params.weights === 'object') {
        const cleanedW: Record<string, number> = {};
        for (const [k, v] of Object.entries(jsonObj.params.weights)) {
          if (typeof v === 'number' && Number.isFinite(v) && v > 0) {
            cleanedW[k] = v > 1 ? v / 100 : v;
          }
        }
        if (Object.keys(cleanedW).length > 0) {
          jsonObj.params.weights = cleanedW;
        } else {
          delete jsonObj.params.weights;
        }
      }
    }

    const sanitized = sanitizeParsedClaim(jsonObj);
    if (!sanitized) {
      throw new Error('Gemini JSON failed schema validation');
    }

    // Always merge offline red flags so rule-based flags are never dropped
    const offlineFlags = detectRedFlags(claimText);
    const mergedRedFlags = Array.from(
      new Set([
        ...offlineFlags.map((f) => `${f.phrase}: ${f.reason}`),
        ...sanitized.redFlags,
      ]),
    );

    return {
      parsed: {
        ...sanitized,
        redFlags: mergedRedFlags,
      },
      redFlagDetails: offlineFlags,
      parserUsed: 'gemini',
      fallbackTriggered: false,
    };
  } catch {
    // Silent fallback to deterministic keyword parser
    return {
      parsed: offline.parsed,
      redFlagDetails: offline.redFlagDetails,
      parserUsed: 'keyword',
      fallbackTriggered: true,
    };
  }
}

const NARRATION_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    headline: { type: Type.STRING },
    whatThisMeans: { type: Type.STRING },
    whatCouldGoWrong: { type: Type.STRING },
    whatToVerify: { type: Type.STRING },
  },
  required: ['headline', 'whatThisMeans', 'whatCouldGoWrong', 'whatToVerify'],
};

/**
 * Optional Gemini narration strictly fed ONLY engine-computed numbers,
 * then audited by numberGuard. Any number mismatch discards AI narration and returns the template.
 */
export async function narrateReportServer(
  report: FullBacktestReport,
  readingLevel: ReadingLevel,
  redFlags: RedFlagMatch[] = [],
  apiKey?: string,
): Promise<StructuredExplanation> {
  const templateFallback = buildTemplateExplanation(report, readingLevel, redFlags);
  const key = (apiKey ?? process.env.GEMINI_API_KEY ?? '').trim();

  if (!key) {
    return templateFallback;
  }

  try {
    const ai = createClient(key);
    const s = report.strategy.metrics;
    const spy = report.baselines.spy.metrics;
    const eq = report.baselines.equalWeight.metrics;
    const sf = report.baselines.sixtyForty.metrics;

    const factsPayload = {
      ruleDescription: report.ruleDescription,
      periodLabel: report.periodLabel,
      startDate: report.startDate,
      endDate: report.endDate,
      costBps: report.costBps,
      cashAnnualRatePct: 0,
      verdict: report.verdict.verdict,
      loweredDrawdownButLoweredReturn: report.verdict.loweredDrawdownButLoweredReturn,
      strategy: {
        endingValueOf100: Number(s.endingValue.toFixed(2)),
        totalReturnPct: formatPct(s.totalReturn),
        cagrPct: formatPct(s.cagr),
        volatilityPct: formatPct(s.annualizedVolatility),
        sharpeRatio: Number(s.sharpeRatio.toFixed(2)),
        maxDrawdownPct: formatPct(s.maxDrawdown),
        trades: s.trades,
      },
      baselines: {
        spy: {
          endingValueOf100: Number(spy.endingValue.toFixed(2)),
          cagrPct: formatPct(spy.cagr),
          maxDrawdownPct: formatPct(spy.maxDrawdown),
        },
        equalWeight: {
          label: report.baselines.equalWeight.label,
          endingValueOf100: Number(eq.endingValue.toFixed(2)),
          cagrPct: formatPct(eq.cagr),
          maxDrawdownPct: formatPct(eq.maxDrawdown),
        },
        sixtyForty: {
          endingValueOf100: Number(sf.endingValue.toFixed(2)),
          cagrPct: formatPct(sf.cagr),
          maxDrawdownPct: formatPct(sf.maxDrawdown),
        },
      },
      stressTest: {
        windowYears: report.stressTest.windowYears,
        windowCount: report.stressTest.windowCount,
        beatSpyPct: `${(report.stressTest.vsSpy.winRate * 100).toFixed(1)}%`,
        medianDiffVsSpyPct: formatPct(report.stressTest.vsSpy.medianDiff),
        worstWindowDrawdownPct: formatPct(report.stressTest.worstWindowDrawdown),
      },
    };

    const instruction = [
      'You are an educational financial literacy narrator for Hype Check.',
      `Reading level: ${readingLevel === 'simple' ? 'Simple plain English for beginners' : 'Detailed quantitative explanation'}.`,
      'STRICT RULES:',
      '1. Use ONLY the numbers explicitly provided in the JSON input. NEVER invent, compute, or introduce any new number.',
      '2. NEVER predict future performance, NEVER guarantee returns, and NEVER give personal financial advice.',
      '3. Keep each field concise (2-4 sentences).',
      '4. If loweredDrawdownButLoweredReturn is true, explicitly note that lower drawdown came with lower return.',
    ].join('\n');

    const response = await ai.models.generateContent({
      model: GEMINI_MODEL,
      contents: `Narrate these deterministic backtest numbers without adding any new facts or numbers:\n${JSON.stringify(factsPayload)}`,
      config: {
        systemInstruction: instruction,
        responseMimeType: 'application/json',
        responseSchema: NARRATION_SCHEMA,
        seed: 0,
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
      },
    });

    const rawText = response.text;
    if (!rawText) {
      return templateFallback;
    }

    const parsed = JSON.parse(rawText) as {
      headline?: string;
      whatThisMeans?: string;
      whatCouldGoWrong?: string;
      whatToVerify?: string;
    };

    if (
      typeof parsed.headline !== 'string' ||
      typeof parsed.whatThisMeans !== 'string' ||
      typeof parsed.whatCouldGoWrong !== 'string' ||
      typeof parsed.whatToVerify !== 'string'
    ) {
      return templateFallback;
    }

    const combined = `${parsed.headline}\n${parsed.whatThisMeans}\n${parsed.whatCouldGoWrong}\n${parsed.whatToVerify}`;
    const guard = verifyNarrationNumbers(combined, report);
    if (!guard.passed) {
      return templateFallback;
    }

    return {
      readingLevel,
      headline: parsed.headline.trim(),
      whatThisMeans: parsed.whatThisMeans.trim(),
      whatCouldGoWrong: parsed.whatCouldGoWrong.trim(),
      whatToVerify: parsed.whatToVerify.trim(),
      drawdownNote: templateFallback.drawdownNote,
      source: 'gemini',
      checkedAgainstEngine: true,
    };
  } catch {
    return templateFallback;
  }
}
