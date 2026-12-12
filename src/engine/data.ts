/**
 * Pure TypeScript market data loader, historical 3-month T-bill proxy schedule, and configuration.
 * Contains zero UI or network imports so it runs in browser, Node server, and CLI.
 */

export const SUPPORTED_ASSETS = ['SPY', 'QQQ', 'AGG', 'GLD', 'EFA', 'VNQ'] as const;
export type AssetSymbol = (typeof SUPPORTED_ASSETS)[number];

export const ASSET_METADATA: Record<AssetSymbol, { name: string; category: string }> = {
  SPY: { name: 'S&P 500 ETF', category: 'US Large-Cap Stocks' },
  QQQ: { name: 'Nasdaq-100 ETF', category: 'US Tech / Growth Stocks' },
  AGG: { name: 'US Aggregate Bond ETF', category: 'US Investment-Grade Bonds' },
  GLD: { name: 'Gold Shares ETF', category: 'Commodities / Gold' },
  EFA: { name: 'MSCI EAFE ETF', category: 'International Developed Stocks' },
  VNQ: { name: 'US Real Estate ETF', category: 'Real Estate (REITs)' },
};

export type PeriodId = 'development' | 'test';
export type CashYieldMode = 'zero' | 'tbill';

export interface TaxConfig {
  enabled: boolean;
  shortTermRate: number; // e.g. 0.24 for 24%
  longTermRate: number; // e.g. 0.15 for 15%
}

export const TAX_PRESETS: Record<
  'none' | 'moderate' | 'high',
  { label: string; config: TaxConfig }
> = {
  none: {
    label: 'Tax-Deferred (0% / 0%)',
    config: { enabled: false, shortTermRate: 0, longTermRate: 0 },
  },
  moderate: {
    label: 'Moderate (24% ST / 15% LT)',
    config: { enabled: true, shortTermRate: 0.24, longTermRate: 0.15 },
  },
  high: {
    label: 'High Bracket (37% ST / 20% LT)',
    config: { enabled: true, shortTermRate: 0.37, longTermRate: 0.2 },
  },
};

export interface PeriodConfig {
  id: PeriodId;
  label: string;
  shortLabel: string;
  start: string;
  end: string;
}

/**
 * Fixed out-of-sample protocol periods — declared in config and never tuned on results.
 */
export const PERIODS: Record<PeriodId, PeriodConfig> = {
  development: {
    id: 'development',
    label: 'Development Period (2005–2014)',
    shortLabel: '2005–2014 (Dev)',
    start: '2005-01-01',
    end: '2014-12-31',
  },
  test: {
    id: 'test',
    label: 'Test Period (2015–2025)',
    shortLabel: '2015–2025 (Test)',
    start: '2015-01-01',
    end: '2025-12-31',
  },
};

/**
 * Historical US 3-Month Treasury-Bill annual yield proxy (BIL / 3M T-bill average annual rates).
 * Used only when the user explicitly toggles cashYieldMode = 'tbill'.
 */
export const TBILL_ANNUAL_RATE_BY_YEAR: Record<number, number> = {
  2005: 0.0315,
  2006: 0.0473,
  2007: 0.0436,
  2008: 0.0137,
  2009: 0.0015,
  2010: 0.0014,
  2011: 0.0005,
  2012: 0.0009,
  2013: 0.0006,
  2014: 0.0003,
  2015: 0.0005,
  2016: 0.0032,
  2017: 0.0093,
  2018: 0.0194,
  2019: 0.0206,
  2020: 0.0037,
  2021: 0.0005,
  2022: 0.0202,
  2023: 0.0507,
  2024: 0.0497,
  2025: 0.0425,
};

export function getDailyCashReturn(isoDate: string, mode: CashYieldMode): number {
  if (mode === 'zero') return 0;
  const year = Number(isoDate.slice(0, 4));
  const annual = TBILL_ANNUAL_RATE_BY_YEAR[year] ?? 0.02;
  return Math.pow(1 + annual, 1 / ENGINE_DEFAULTS.tradingDaysPerYear) - 1;
}

export const ENGINE_DEFAULTS = {
  defaultCostBps: 5,
  cashAnnualRate: 0,
  defaultCashYieldMode: 'zero' as CashYieldMode,
  riskFreeRate: 0,
  tradingDaysPerYear: 252,
  defaultPeriod: 'test' as PeriodId,
  defaultSmaWindow: 200,
  stressWindowYears: 5,
  verdictMinSpyWinRate: 0.6,
} as const;

export interface PriceRow {
  date: string; // YYYY-MM-DD
  prices: Record<AssetSymbol, number>;
}

export interface PriceDataset {
  rows: PriceRow[];
  startDate: string;
  endDate: string;
  isSynthetic: boolean;
}

export function isSupportedAsset(symbol: string): symbol is AssetSymbol {
  return (SUPPORTED_ASSETS as readonly string[]).includes(symbol.toUpperCase());
}

/**
 * Parse a CSV string with columns: Date,SPY,QQQ,AGG,GLD,EFA,VNQ
 * Handles LF, CRLF, and CR line endings safely.
 */
export function parsePricesCsv(csvText: string, isSynthetic = false): PriceDataset {
  const rawLines = csvText
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line.length > 0);

  if (rawLines.length < 2) {
    throw new Error('Price dataset CSV is empty or missing data rows.');
  }

  const headerCols = rawLines[0].split(',').map((h) => h.trim());
  const dateIdx = headerCols.findIndex((h) => h.toLowerCase() === 'date');
  if (dateIdx === -1) {
    throw new Error('Price dataset CSV is missing the required "Date" column.');
  }

  const assetIndices: Record<AssetSymbol, number> = {} as Record<AssetSymbol, number>;
  for (const sym of SUPPORTED_ASSETS) {
    const idx = headerCols.findIndex((h) => h.toUpperCase() === sym);
    if (idx === -1) {
      throw new Error(`Price dataset CSV is missing required column "${sym}".`);
    }
    assetIndices[sym] = idx;
  }

  const rows: PriceRow[] = [];
  for (let i = 1; i < rawLines.length; i++) {
    const cols = rawLines[i].split(',');
    const date = (cols[dateIdx] ?? '').trim();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      continue;
    }

    const prices = {} as Record<AssetSymbol, number>;
    let valid = true;
    for (const sym of SUPPORTED_ASSETS) {
      const val = Number((cols[assetIndices[sym]] ?? '').trim());
      if (!Number.isFinite(val) || val <= 0) {
        valid = false;
        break;
      }
      prices[sym] = val;
    }

    if (valid) {
      rows.push({ date, prices });
    }
  }

  if (rows.length < 2) {
    throw new Error('Price dataset CSV contains fewer than 2 valid trading days.');
  }

  rows.sort((a, b) => a.date.localeCompare(b.date));

  return {
    rows,
    startDate: rows[0].date,
    endDate: rows[rows.length - 1].date,
    isSynthetic,
  };
}

/**
 * Return start and end indices (inclusive) inside dataset.rows for a date range.
 */
export function findDateRangeIndices(
  rows: PriceRow[],
  startDate: string,
  endDate: string,
): { startIdx: number; endIdx: number } {
  let startIdx = -1;
  let endIdx = -1;

  for (let i = 0; i < rows.length; i++) {
    const d = rows[i].date;
    if (d >= startDate && startIdx === -1) {
      startIdx = i;
    }
    if (d <= endDate) {
      endIdx = i;
    }
  }

  if (startIdx === -1 || endIdx === -1 || endIdx <= startIdx) {
    throw new Error(
      `Insufficient price data between ${startDate} and ${endDate} (found indices ${startIdx}..${endIdx}).`,
    );
  }

  return { startIdx, endIdx };
}
