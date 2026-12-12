/**
 * Deterministic offline keyword & regex parser for investing claims.
 * Maps claims onto the exact Hype Check 3-rule menu and 6-ETF universe,
 * or marks them untestable with a clear plain-English explanation.
 */

import { AssetSymbol, ENGINE_DEFAULTS, SUPPORTED_ASSETS } from '../engine/data.ts';
import {
  RedFlagLanguage,
  detectRedFlags,
  extractQuotedReturnClaim,
  hasStatedTimeframe,
} from './redFlags.ts';
import { ParsedClaim, RedFlagMatch } from './schema.ts';

const UNSUPPORTED_ASSET_PATTERNS: Array<{ pattern: RegExp; label: string }> = [
  { pattern: /\b(bitcoin|btc|ethereum|eth|dogecoin|doge|solana|crypto|cryptocurrency|staking|altcoin|nft)\b/i, label: 'cryptocurrencies' },
  { pattern: /\b(nvidia|nvda|tesla|tsla|apple|aapl|microsoft|msft|amazon|amzn|gamestop|gme|amc|biotech\s+stock|penny\s+stocks?|stock\s+xyz)\b/i, label: 'individual stocks' },
  { pattern: /\b(options?|covered\s+calls?|put\s+options?|call\s+options?|\bputs\b|calls?\s+on|0dte)\b/i, label: 'options strategies' },
  { pattern: /\b(forex|eur\/usd|usd\/jpy|currency\s+pairs?|fx\s+trading)\b/i, label: 'forex trading' },
  { pattern: /\b(futures?|oil\s+futures?|short\s+\w+\s+futures?)\b/i, label: 'futures or short selling' },
  { pattern: /\b(private\s+credit|venture\s+capital|syndication|hedge\s+fund)\b/i, label: 'private or illiquid funds' },
  { pattern: /\b(treasury\s+ladder|gold\s+bars?|physical\s+gold|emerging[\s-]*market\s+small[\s-]*cap|dividend\s+growth|p\/e\s+hits?)\b/i, label: 'assets or selection criteria outside our 6-ETF dataset' },
];

const UNSUPPORTED_STRATEGY_PATTERNS: Array<{ pattern: RegExp; reason: string }> = [
  {
    pattern: /\b(will\s+hit\s+\$|price\s+target|after\s+the\s+next\s+earnings|before\s+friday|fda\s+announcement)\b/i,
    reason: 'Price targets and event-based stock predictions cannot be backtested as systematic rules.',
  },
  {
    pattern: /\b(on\s+mondays?\s+and\s+sell\s+on\s+fridays?|day\s+trad(?:e|ing)|15-minute|rsi\s+divergence|short\s+sell|shorting)\b/i,
    reason: 'Short-term calendar/intraday/technical indicator trading is outside Hype Check’s 3-rule menu (trend SMA, monthly equal-weight rebalance, or monthly fixed mix).',
  },
  {
    pattern: /\b(pick\s+the\s+top\s+\d+|unusual\s+social\s+media\s+volume|never\s+own\s+stocks)\b/i,
    reason: 'Stock picking and custom discretionary rules are outside Hype Check’s 3-rule menu.',
  },
];

const ASSET_SYNONYMS: Array<{ pattern: RegExp; symbol: AssetSymbol }> = [
  { pattern: /\bSPY\b|s\s*&\s*p\s*500/i, symbol: 'SPY' },
  { pattern: /\bQQQ\b|nasdaq[\s-]*100|nasdaq/i, symbol: 'QQQ' },
  { pattern: /\bAGG\b|\bus\s+bonds?\b|\bbonds?\b/i, symbol: 'AGG' },
  { pattern: /\bGLD\b|\bgold\b/i, symbol: 'GLD' },
  { pattern: /\bEFA\b|\binternational\s+(?:developed\s+)?stocks?\b|\beafe\b/i, symbol: 'EFA' },
  { pattern: /\bVNQ\b|\breits?\b|\breal\s+estate\s+etf\b/i, symbol: 'VNQ' },
];

function extractAssets(text: string): AssetSymbol[] {
  if (/\ball\s+six\b|\ball\s+6\b/i.test(text)) {
    return [...SUPPORTED_ASSETS];
  }
  const found: Array<{ symbol: AssetSymbol; index: number }> = [];
  for (const item of ASSET_SYNONYMS) {
    const match = item.pattern.exec(text);
    if (match) {
      if (!found.some((f) => f.symbol === item.symbol)) {
        found.push({ symbol: item.symbol, index: match.index });
      }
    }
  }
  found.sort((a, b) => a.index - b.index);
  return found.map((f) => f.symbol);
}

/**
 * Extract explicit percentage weights for fixed_mix claims:
 * - "60% in SPY and 40% in AGG"
 * - "50% SPY, 30% AGG, and 20% GLD"
 * - "60/40" or "70/30" or "80/20"
 */
function extractFixedMixWeights(
  text: string,
  assets: AssetSymbol[],
): Record<string, number> | null {
  // Pattern 1: explicit "NN% [in|of]? ASSET"
  const explicitRegex =
    /(\d{1,3})\s*%\s*(?:in\s+|of\s+|to\s+)?(SPY|QQQ|AGG|GLD|EFA|VNQ|s\s*&\s*p\s*500|nasdaq|bonds?|gold|reits?)\b/gi;
  const weights: Record<string, number> = {};
  let match: RegExpExecArray | null;
  let matchCount = 0;

  while ((match = explicitRegex.exec(text)) !== null) {
    const pct = Number(match[1]);
    const rawSym = match[2].toLowerCase();
    let sym: AssetSymbol | null = null;
    if (/^spy|s\s*&\s*p/.test(rawSym)) sym = 'SPY';
    else if (/^qqq|nasdaq/.test(rawSym)) sym = 'QQQ';
    else if (/^agg|bond/.test(rawSym)) sym = 'AGG';
    else if (/^gld|gold/.test(rawSym)) sym = 'GLD';
    else if (/^efa/.test(rawSym)) sym = 'EFA';
    else if (/^vnq|reit/.test(rawSym)) sym = 'VNQ';

    if (sym && pct > 0 && pct < 100) {
      weights[sym] = pct / 100;
      matchCount++;
    }
  }

  if (matchCount >= 2) {
    return normalizeWeightObject(weights);
  }

  // Pattern 2: slash ratio like "60/40", "70/30", "80/20"
  const slashMatch = text.match(/\b(\d{2})\s*\/\s*(\d{2})\b/);
  if (slashMatch) {
    const a = Number(slashMatch[1]);
    const b = Number(slashMatch[2]);
    if (a > 0 && b > 0 && a + b === 100) {
      const first: AssetSymbol = assets[0] ?? 'SPY';
      const second: AssetSymbol = assets[1] ?? (first === 'AGG' ? 'SPY' : 'AGG');
      return normalizeWeightObject({ [first]: a / 100, [second]: b / 100 });
    }
  }

  return null;
}

function normalizeWeightObject(raw: Record<string, number>): Record<string, number> {
  const sum = Object.values(raw).reduce((acc, v) => acc + v, 0);
  if (sum <= 0) return { SPY: 0.6, AGG: 0.4 };
  const out: Record<string, number> = {};
  for (const [k, v] of Object.entries(raw)) {
    out[k] = Number((v / sum).toFixed(4));
  }
  return out;
}

export function parseClaimWithKeywords(
  claimText: string,
  language: RedFlagLanguage = 'auto',
): {
  parsed: ParsedClaim;
  redFlagDetails: RedFlagMatch[];
} {
  const trimmed = claimText.trim();
  const redFlagDetails = detectRedFlags(trimmed, language);
  const redFlags = redFlagDetails.map((f) => `${f.phrase}: ${f.reason}`);
  const quotedReturnClaim = extractQuotedReturnClaim(trimmed);
  const timeframeStated = hasStatedTimeframe(trimmed);

  if (!trimmed) {
    return {
      parsed: {
        testable: false,
        ruleType: null,
        assets: [],
        params: {},
        quotedReturnClaim: null,
        timeframeStated: false,
        redFlags: [],
        untestableReason: 'Please enter an investing claim to test.',
        confidence: 'high',
      },
      redFlagDetails: [],
    };
  }

  // 1. Check unsupported asset classes first
  for (const u of UNSUPPORTED_ASSET_PATTERNS) {
    if (u.pattern.test(trimmed)) {
      return {
        parsed: {
          testable: false,
          ruleType: null,
          assets: [],
          params: {},
          quotedReturnClaim,
          timeframeStated,
          redFlags,
          untestableReason: `This claim involves ${u.label}, which are not in Hype Check's 6-ETF historical dataset (SPY, QQQ, AGG, GLD, EFA, VNQ).`,
          confidence: 'high',
        },
        redFlagDetails,
      };
    }
  }

  // 2. Check unsupported strategies (price targets, day trading, stock picking)
  for (const u of UNSUPPORTED_STRATEGY_PATTERNS) {
    if (u.pattern.test(trimmed)) {
      return {
        parsed: {
          testable: false,
          ruleType: null,
          assets: extractAssets(trimmed),
          params: {},
          quotedReturnClaim,
          timeframeStated,
          redFlags,
          untestableReason: u.reason,
          confidence: 'high',
        },
        redFlagDetails,
      };
    }
  }

  const assets = extractAssets(trimmed);

  // 3. Detect "trend" rule (moving average / SMA / trend filter)
  const isTrend =
    /\b(moving\s+average|sma|\d{2,3}[\s-]*day\s+(?:simple\s+)?(?:moving\s+)?(?:average|sma|trend)|trend\s+(?:filter|rule|following)|above\s+(?:its|the)\s+\d{2,3}[\s-]*day)\b/i.test(
      trimmed,
    );

  if (isTrend) {
    const windowMatch = trimmed.match(/\b(\d{2,3})[\s-]*day\b/i);
    const smaWindow = windowMatch
      ? Math.max(5, Math.min(500, Number(windowMatch[1])))
      : ENGINE_DEFAULTS.defaultSmaWindow;
    const targetAsset: AssetSymbol = assets[0] ?? 'SPY';

    return {
      parsed: {
        testable: true,
        ruleType: 'trend',
        assets: [targetAsset],
        params: { smaWindow },
        quotedReturnClaim,
        timeframeStated,
        redFlags,
        untestableReason: null,
        confidence: assets.length > 0 && windowMatch ? 'high' : 'medium',
      },
      redFlagDetails,
    };
  }

  // 4. Detect "fixed_mix" rule (explicit percentage split or 60/40, 70/30, 80/20)
  const extractedWeights = extractFixedMixWeights(trimmed, assets);
  const mentionsFixedMix = /\b(fixed\s+mix|fixed\s+allocation|60\s*\/\s*40|70\s*\/\s*30|80\s*\/\s*20|50\s*\/\s*50)\b/i.test(
    trimmed,
  );

  if (extractedWeights || mentionsFixedMix) {
    const weights = extractedWeights ?? { SPY: 0.6, AGG: 0.4 };
    const mixAssets = Object.keys(weights) as AssetSymbol[];
    return {
      parsed: {
        testable: true,
        ruleType: 'fixed_mix',
        assets: mixAssets,
        params: { weights },
        quotedReturnClaim,
        timeframeStated,
        redFlags,
        untestableReason: null,
        confidence: extractedWeights ? 'high' : 'medium',
      },
      redFlagDetails,
    };
  }

  // 5. Detect "rebalance" rule (monthly equal-weight rebalance)
  const isRebalance =
    /\b(rebalanc(?:e|ed|ing)|equal[\s-]*weight|equally\s+across|equal\s+parts|split\s+(?:money|equally))\b/i.test(
      trimmed,
    );

  if (isRebalance) {
    const rebalanceAssets: AssetSymbol[] =
      assets.length >= 2 ? assets : assets.length === 1 ? [assets[0], assets[0] === 'AGG' ? 'SPY' : 'AGG'] : ['SPY', 'AGG'];

    return {
      parsed: {
        testable: true,
        ruleType: 'rebalance',
        assets: rebalanceAssets,
        params: {},
        quotedReturnClaim,
        timeframeStated,
        redFlags,
        untestableReason: null,
        confidence: assets.length >= 2 ? 'high' : 'medium',
      },
      redFlagDetails,
    };
  }

  // 6. Otherwise untestable
  return {
    parsed: {
      testable: false,
      ruleType: null,
      assets,
      params: {},
      quotedReturnClaim,
      timeframeStated,
      redFlags,
      untestableReason:
        'Could not match this claim to our 3 testable rules: (1) N-day moving average trend filter, (2) monthly equal-weight rebalance, or (3) monthly fixed mix across SPY, QQQ, AGG, GLD, EFA, VNQ.',
      confidence: 'medium',
    },
    redFlagDetails,
  };
}

/**
 * Simple naive baseline used for evaluation comparison:
 * only checks if the word "average" appears (marks trend) else untestable.
 */
export function naiveParserBaseline(claimText: string): {
  testable: boolean;
  ruleType: 'trend' | 'rebalance' | 'fixed_mix' | null;
} {
  if (/\baverage\b/i.test(claimText)) {
    return { testable: true, ruleType: 'trend' };
  }
  return { testable: false, ruleType: null };
}
