# Hype Check

> **Paste an investing claim. See if it holds up.**

Hype Check is an educational full-stack web application that helps beginner investors test investing claims against real historical ETF data and helps consumer-protection reviewers screen batches of claims at once.

**Disclaimer:** *Backtested results are not predictions. Not financial advice.*

---

## Core Design Principles

1. **Real Market Data Only:** All real backtests read daily adjusted closes from `data/prices.csv` (`Date, SPY, QQQ, AGG, GLD, EFA, VNQ`, `2005-01-03` to `2025-12-31`). A separate synthetic file (`data/sample_synthetic.csv`) exists strictly for UI testing and triggers a persistent red `"SYNTHETIC DATA - NOT REAL"` banner.
2. **Deterministic Engine Owns Numbers & Verdicts:** All financial math lives in pure TypeScript (`src/engine/`) with zero UI or network imports. AI never computes metrics or verdicts; optional Gemini calls are strictly limited to structured rule parsing (with silent keyword fallback) and narration audited by `numberGuard`.
3. **Full Offline / Demo Mode:** Runs cleanly with **no API key**. A visible badge displays `"AI mode (Gemini)"` or `"Offline mode (keyword parser + templates)"`. `GEMINI_API_KEY` is read strictly on the server via environment variables.

---

## Quick Start

```bash
npm install
npm run dev       # Starts Express + Vite on http://localhost:3000
npm test          # Runs deterministic Vitest engine, parser, red-flag & numberGuard suite
npm run evaluate  # Recomputes results/*.json and syncs the evaluation tables below
```

Optional AI mode: copy `.env.example` to `.env` and add `GEMINI_API_KEY` on the server (never commit `.env`).

---

## Deterministic Evaluation Results

The tables below are generated directly by `npm run evaluate` from `data/prices.csv` and `data/claims_labeled.csv`:

<!-- EVAL_RESULTS_START -->
### Backtest Rules vs Baselines (Test Period: 2015–2025, 5 bps Cost, 0% Cash)

| Strategy (Test 2015–2025, 5 bps) | CAGR | Total Return | Max DD | Sharpe | Trades | SPY 5y Win % | Verdict |
|---|---:|---:|---:|---:|---:|---:|---|
| SPY 200-day SMA Trend | 8.6% | 146.6% | -24.2% | 0.75 | 60 | 0.0% | **Didn't hold up** |
| QQQ 200-day SMA Trend | 13.6% | 306.2% | -25.8% | 0.86 | 56 | 84.7% | **Mixed** |
| Monthly Rebalance (SPY/AGG/GLD) | 9.4% | 169.8% | -16.5% | 1.11 | 131 | 0.0% | **Mixed** |
| Monthly Rebalance (All 6 ETFs) | 10.1% | 188.5% | -24.1% | 0.85 | 131 | 0.0% | **Mixed** |
| Fixed Mix 60/40 (SPY/AGG) | 8.9% | 156.4% | -21.5% | 0.84 | 131 | 0.0% | **Mixed** |

### Claim Parser Evaluation (50 Labelled Claims)

| Parser | Testable Accuracy | Exact Rule-Type Accuracy | Notes |
|---|---:|---:|---|
| Keyword parser (offline) | 100.0% (50/50) | 100.0% (50/50) | Deterministic regex/keyword rules |
| Naive baseline (`"average"` only) | 54.0% (27/50) | 54.0% (27/50) | Simple keyword baseline |
| Gemini parser (cached) | — | — | Gemini not run |

### Red-Flag Detector Evaluation (50 Labelled Claims)

| Red-Flag Detector | Precision | Recall | F1 | Accuracy |
|---|---:|---:|---:|---:|
| Rule-based detector (offline) | 100.0% | 100.0% | 100.0% | 100.0% |
| Naive baseline (`"guaranteed"` only) | 100.0% | 22.7% | 37.0% | 66.0% |
<!-- EVAL_RESULTS_END -->

---

## Project Structure

- `data/` — `prices.csv` (real adjusted closes), `sample_synthetic.csv` (UI testing only), `claims_labeled.csv` (50 labelled test claims), `README.md`
- `src/engine/` — Pure TypeScript deterministic backtest engine (`data.ts`, `rules.ts`, `backtest.ts`, `metrics.ts`, `stress.ts`)
- `src/parser/` — `schema.ts`, `keywordParser.ts`, `redFlags.ts`, `geminiParser.ts` (server-side only), `csv.ts`
- `src/explain/` — `template.ts` (Simple & Detailed), `numberGuard.ts`
- `src/ui/` — Manga-noir dark/light UI, lazy-loaded Three.js hero, accessible charts, 5-panel story intro, Reviewer Mode, Judges' Corner, PDF export
- `scripts/evaluate.ts` — Deterministic evaluation CLI
- `results/` — JSON outputs from `npm run evaluate`
- `tests/` — Vitest unit tests
- `LIMITATIONS.md` & `ATTRIBUTION.md`
