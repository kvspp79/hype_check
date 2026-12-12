/**
 * Strategy rules menu and deterministic signal computation (strictly no look-ahead).
 */

import { AssetSymbol, ENGINE_DEFAULTS, PriceRow, SUPPORTED_ASSETS, isSupportedAsset } from './data.ts';

export type RuleType = 'trend' | 'rebalance' | 'fixed_mix';

export interface RuleParams {
  smaWindow?: number; // for 'trend', default 200
  weights?: Record<string, number>; // for 'fixed_mix', sums to 1.0 (e.g. { SPY: 0.6, AGG: 0.4 })
}

export interface StrategyRule {
  ruleType: RuleType;
  assets: AssetSymbol[];
  params: RuleParams;
}

export type WeightMap = Record<AssetSymbol, number>;

export function zeroWeights(): WeightMap {
  return { SPY: 0, QQQ: 0, AGG: 0, GLD: 0, EFA: 0, VNQ: 0 };
}

/**
 * Normalize and sanitize a rule into valid assets and parameters.
 */
export function normalizeRule(rule: {
  ruleType: RuleType;
  assets: string[];
  params?: RuleParams;
}): StrategyRule {
  const cleanedAssets: AssetSymbol[] = [];
  for (const a of rule.assets) {
    const up = a.toUpperCase();
    if (isSupportedAsset(up) && !cleanedAssets.includes(up)) {
      cleanedAssets.push(up);
    }
  }

  if (rule.ruleType === 'trend') {
    const asset: AssetSymbol = cleanedAssets[0] ?? 'SPY';
    const rawWindow = Number(rule.params?.smaWindow ?? ENGINE_DEFAULTS.defaultSmaWindow);
    const smaWindow = Number.isFinite(rawWindow)
      ? Math.max(5, Math.min(500, Math.round(rawWindow)))
      : ENGINE_DEFAULTS.defaultSmaWindow;
    return {
      ruleType: 'trend',
      assets: [asset],
      params: { smaWindow },
    };
  }

  if (rule.ruleType === 'rebalance') {
    const assets: AssetSymbol[] =
      cleanedAssets.length >= 2 ? cleanedAssets : cleanedAssets.length === 1 ? [cleanedAssets[0], 'AGG'] : ['SPY', 'AGG'];
    // Avoid duplicate if cleanedAssets[0] was 'AGG'
    const uniqueAssets = Array.from(new Set(assets)) as AssetSymbol[];
    if (uniqueAssets.length < 2) {
      uniqueAssets.push('SPY');
    }
    return {
      ruleType: 'rebalance',
      assets: uniqueAssets,
      params: {},
    };
  }

  // fixed_mix
  const rawWeights = rule.params?.weights ?? {};
  const validWeights: Record<string, number> = {};
  let sum = 0;

  for (const [k, v] of Object.entries(rawWeights)) {
    const up = k.toUpperCase();
    const num = Number(v);
    if (isSupportedAsset(up) && Number.isFinite(num) && num > 0) {
      validWeights[up] = num;
      sum += num;
    }
  }

  if (sum <= 0) {
    // Default 60% SPY / 40% AGG
    return {
      ruleType: 'fixed_mix',
      assets: ['SPY', 'AGG'],
      params: { weights: { SPY: 0.6, AGG: 0.4 } },
    };
  }

  const normalizedWeights: Record<string, number> = {};
  const mixAssets: AssetSymbol[] = [];
  for (const [k, v] of Object.entries(validWeights)) {
    normalizedWeights[k] = Number((v / sum).toFixed(6));
    mixAssets.push(k as AssetSymbol);
  }
  // Correct tiny rounding drift on first asset
  const totalNorm = Object.values(normalizedWeights).reduce((acc, x) => acc + x, 0);
  if (mixAssets.length > 0 && Math.abs(1 - totalNorm) > 1e-9) {
    normalizedWeights[mixAssets[0]] = Number((normalizedWeights[mixAssets[0]] + (1 - totalNorm)).toFixed(6));
  }

  return {
    ruleType: 'fixed_mix',
    assets: mixAssets,
    params: { weights: normalizedWeights },
  };
}

/**
 * Compute Simple Moving Average of `asset` over the `window` closes ending at `endIndex` (inclusive).
 * Uses ONLY rows[endIndex - window + 1 .. endIndex]. Returns null if insufficient history.
 */
export function computeSmaAt(
  rows: PriceRow[],
  asset: AssetSymbol,
  endIndex: number,
  window: number,
): number | null {
  if (endIndex < window - 1 || endIndex >= rows.length || window <= 0) {
    return null;
  }
  let sum = 0;
  const start = endIndex - window + 1;
  for (let i = start; i <= endIndex; i++) {
    sum += rows[i].prices[asset];
  }
  return sum / window;
}

/**
 * Compute target weights to be executed at the close of `executionIdx`,
 * using ONLY market data up to `executionIdx - 1` (previous day's close).
 *
 * Returns null if no trade/rebalance is scheduled on `executionIdx` (let weights drift).
 */
export function computeTargetWeightsForClose(
  rows: PriceRow[],
  rule: StrategyRule,
  executionIdx: number,
  isInitialDay: boolean,
): WeightMap | null {
  if (rule.ruleType === 'trend') {
    const asset = rule.assets[0];
    const window = rule.params.smaWindow ?? ENGINE_DEFAULTS.defaultSmaWindow;
    const signalIdx = executionIdx - 1;
    const weights = zeroWeights();

    if (signalIdx < 0) {
      return weights; // cash when no prior close exists
    }

    const sma = computeSmaAt(rows, asset, signalIdx, window);
    if (sma === null) {
      return weights; // cash during initial warmup
    }

    const prevClose = rows[signalIdx].prices[asset];
    if (prevClose > sma) {
      weights[asset] = 1;
    }
    return weights;
  }

  if (rule.ruleType === 'rebalance') {
    const shouldRebalance = isInitialDay || isFirstTradingDayOfMonth(rows, executionIdx);
    if (!shouldRebalance) {
      return null;
    }
    const weights = zeroWeights();
    const eq = 1 / rule.assets.length;
    for (const sym of rule.assets) {
      weights[sym] = eq;
    }
    return weights;
  }

  // fixed_mix (monthly rebalanced)
  const shouldRebalance = isInitialDay || isFirstTradingDayOfMonth(rows, executionIdx);
  if (!shouldRebalance) {
    return null;
  }
  const weights = zeroWeights();
  const raw = rule.params.weights ?? { SPY: 0.6, AGG: 0.4 };
  for (const sym of SUPPORTED_ASSETS) {
    weights[sym] = raw[sym] ?? 0;
  }
  return weights;
}

export function isFirstTradingDayOfMonth(rows: PriceRow[], idx: number): boolean {
  if (idx <= 0) return true;
  // YYYY-MM comparison
  return rows[idx].date.slice(0, 7) !== rows[idx - 1].date.slice(0, 7);
}

/**
 * Plain-English description of a normalized strategy rule for user confirmation.
 */
export function describeRulePlainEnglish(rule: StrategyRule): string {
  if (rule.ruleType === 'trend') {
    const asset = rule.assets[0];
    const n = rule.params.smaWindow ?? ENGINE_DEFAULTS.defaultSmaWindow;
    return `Hold ${asset} only when its previous close is above its ${n}-day simple moving average; otherwise hold cash (0% return).`;
  }
  if (rule.ruleType === 'rebalance') {
    const list = rule.assets.join(', ');
    const pct = (100 / rule.assets.length).toFixed(rule.assets.length % 2 === 0 ? 0 : 1);
    return `Rebalance monthly to equal weights (${pct}% each) across ${list}.`;
  }
  const weights = rule.params.weights ?? { SPY: 0.6, AGG: 0.4 };
  const parts = Object.entries(weights)
    .filter(([, w]) => w > 0)
    .map(([sym, w]) => `${Math.round(w * 100)}% ${sym}`);
  return `Hold a fixed mix of ${parts.join(' / ')}, rebalanced monthly.`;
}

/**
 * Short display label for charts and tables.
 */
export function shortRuleLabel(rule: StrategyRule): string {
  if (rule.ruleType === 'trend') {
    return `${rule.assets[0]} ${rule.params.smaWindow ?? 200}d SMA Trend`;
  }
  if (rule.ruleType === 'rebalance') {
    return `Monthly Equal-Weight (${rule.assets.join('/')})`;
  }
  const weights = rule.params.weights ?? { SPY: 0.6, AGG: 0.4 };
  const parts = Object.entries(weights)
    .filter(([, w]) => w > 0)
    .map(([sym, w]) => `${Math.round(w * 100)}/${sym}`);
  return `Fixed Mix (${parts.join(' + ')})`;
}
