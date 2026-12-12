# Hype Check Market Data

## `prices.csv`
- **Source**: User-provided historical ETF adjusted daily close dataset (adjusted for dividends and splits), covering six liquid US-listed ETFs:
  - `SPY` — SPDR S&P 500 ETF Trust (US Large-Cap Equities)
  - `QQQ` — Invesco QQQ Trust (Nasdaq-100 Equities)
  - `AGG` — iShares Core U.S. Aggregate Bond ETF (US Investment-Grade Bonds)
  - `GLD` — SPDR Gold Shares (Gold)
  - `EFA` — iShares MSCI EAFE ETF (Developed International Equities)
  - `VNQ` — Vanguard Real Estate ETF (US REITs)
- **Date Range**: `2005-01-03` through `2025-12-31` (5,283 trading days).
- **Columns**: `Date,SPY,QQQ,AGG,GLD,EFA,VNQ` (ISO `YYYY-MM-DD` dates, adjusted daily closing prices).
- **Download / Import Date**: Imported from user-supplied CSV dataset during project setup (`2026-12-12`).
- **Licence / Usage Note**: Provided for educational, non-commercial backtesting and evaluation within Hype Check. Do not redistribute raw exchange price feeds commercially without verifying upstream market-data vendor licensing terms.

## `sample_synthetic.csv`
- **Purpose**: Synthetic deterministic price series strictly for UI testing when demonstrating the synthetic-data safeguard.
- **Warning**: Selecting this dataset displays a persistent red banner: `"SYNTHETIC DATA - NOT REAL"`. Never use synthetic data for real claim evaluations.

## `claims_labeled.csv`
- **Purpose**: 50 hand-crafted, plausible example investing claims written specifically for testing parser accuracy and red-flag detection (not quotes from real people or real advertisements).
- **Columns**: `text,testable,ruleType,redFlag`
  - `text`: Plain-English investing claim.
  - `testable`: `true` or `false` (whether it maps to Hype Check's 3-rule menu and 6-ETF universe).
  - `ruleType`: `trend`, `rebalance`, `fixed_mix`, or empty string when untestable.
  - `redFlag`: `true` or `false` (whether the wording contains hype/consumer-protection red flags).
