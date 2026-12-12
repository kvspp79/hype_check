# Hype Check

**Paste an investing claim. Test the evidence. Understand the risk.**

Hype Check is an educational investment-claim evaluation platform that tests common investing claims against historical ETF data. It translates everyday investing statements into structured, testable rules, evaluates their historical performance, and explains the results in plain English.

It also includes **Reviewer Mode**, a batch-screening system that helps consumer-protection reviewers evaluate multiple investment claims through a single CSV upload.

> **Disclaimer:** Historical backtesting does not predict future performance. Hype Check is an educational research project, not financial advice or a regulatory decision-making tool.

---

## 1. Problem

Investing advice is everywhere. Social media posts, financial influencers, advertisements, and online communities frequently promote strategies using claims such as:

- "Buy whenever the price crosses its 200-day moving average."
- "Monthly rebalancing always improves portfolio performance."
- "A 60/40 portfolio is the safest investment strategy."
- "This strategy guarantees consistent returns."

However, many of these claims lack transparent historical evidence, clearly defined evaluation periods, or explanations of their associated risks.

Manually examining these claims is time-consuming, particularly when reviewers must evaluate hundreds of statements.

Hype Check addresses this problem by introducing a reproducible, evidence-driven framework that converts investment claims into structured rules, tests them against historical market data, and identifies potentially misleading language.

## 2. Who it is for

| User | What they do |
|---|---|
| Beginner investor / student | Submit an investing claim, examine its historical performance, and understand its limitations. |
| Consumer-protection reviewer | Upload multiple claims, identify testable and untestable statements, examine red flags, and export evaluation results. |
| Financial education researchers | Explore historical strategy performance, compare benchmarks, and investigate the reliability of investing claims. |

Reviewer Mode is designed as a **decision-support and screening system**. It does not automatically determine whether an investment statement is illegal, misleading, or fraudulent. Human reviewers retain responsibility for final decisions.

## 3. How it works

Hype Check follows a transparent six-stage evaluation pipeline.

1. **Claim Parsing:** Converts natural-language investment statements into structured rules from a predefined strategy library, including moving-average trends, monthly rebalancing, and fixed portfolio allocations. Unsupported claims are classified as untestable, with an explanation.

2. **Rule Confirmation:** Displays the interpreted investment rule in plain English so users can verify that the system understood the original statement correctly.

3. **Historical Backtesting:** Executes the strategy using a deterministic TypeScript backtesting engine and compares its performance against SPY buy-and-hold, equal-weight, and 60/40 portfolio benchmarks.

4. **Robustness Testing:** Evaluates strategies over rolling five-year windows to investigate whether historical performance depends heavily on a particular market period.

5. **Red-Flag Detection:** Identifies potentially misleading expressions, including "guaranteed", "risk-free", and similar absolute performance promises.

6. **Evidence-Based Verdict:** Assigns one of three outcomes: *Held up*, *Mixed*, or *Didn't hold up*, using documented evaluation criteria rather than an AI-generated opinion.

**AI is not responsible for calculating returns or determining the final verdict.**

Optional Gemini integration is restricted to:
- Converting natural-language claims into the predefined rule schema.
- Generating explanations from numerical results already calculated by the backtesting engine.

The `numberGuard` module checks generated explanations against the engine's numerical outputs. When Gemini is unavailable, the system automatically uses its offline keyword parser and predefined explanation templates.

## 4. Quick start (no API key needed)

```bash
npm install
npm run dev        # http://localhost:3000
npm test           # unit tests
npm run evaluate   # regenerates results/*.json and evaluation tables
```

Hype Check operates in **Offline Mode** by default. It uses a keyword-based parser and predefined explanation templates, so no external AI service or API key is required.

For optional Gemini integration:

1. Copy `.env.example` to `.env`.
2. Configure `GEMINI_API_KEY` on the server.
3. Restart the application.

Never commit `.env` or expose API keys in frontend code.

A visible application badge identifies the currently active execution mode.

> **Note for judges:** Use npm as the primary installation and execution workflow. Bun is also supported through the included `bun.lock`.

## 5. Data

- **File:** `data/prices.csv`
- **Assets:** SPY, QQQ, AGG, GLD, EFA, VNQ.
- **Frequency:** Daily adjusted closing prices.
- **Historical coverage:** 2005-01-03 to 2025-12-31.
- **Source:** Yahoo Finance through the `yfinance` library.
- **Download date:** [INSERT ACTUAL DOWNLOAD DATE].

Adjusted prices account for dividends and stock splits, providing a closer approximation of total-return performance than unadjusted closing prices.

Additional datasets:

- `data/sample_synthetic.csv`: Artificially generated data used exclusively for interface and functionality testing. The application displays a prominent warning when this dataset is selected.
- `data/claims_labeled.csv`: Contains 50 author-written investment claims used for initial parser and red-flag detector evaluation.

**Data integrity:** Results presented in this README are generated using the historical ETF dataset, not the synthetic UI-testing dataset.

Yahoo Finance data usage and attribution information are documented in `ATTRIBUTION.md`.

## 6. Evaluation

All evaluation results can be regenerated using:

```bash
npm run evaluate
```

The evaluation command generates the JSON result files and corresponding performance tables. This provides a reproducible method for checking the reported results against the underlying dataset and implementation.

### 6.1 Backtest: Rules vs Baselines

**Experimental configuration**

| Parameter | Configuration |
|---|---|
| Development period | 2005-01-01 to 2014-12-31 |
| Out-of-sample test period | 2015-01-01 to 2025-12-31 |
| Transaction cost | 5 basis points per unit of turnover |
| Cash return | 0% |
| Sharpe risk-free rate | 0% |
| Signal execution | Previous closing-price information only |
| Evaluation windows | Rolling five-year windows |

The following results are obtained from the current evaluation configuration.

| Strategy (2015-2025, 5 bps) | CAGR | Total Return | Max DD | Sharpe | Trades | Beat SPY in rolling 5y windows | Verdict |
|---|---:|---:|---:|---:|---:|---:|---|
| SPY 200-day SMA Trend | 8.6% | 146.6% | -24.2% | 0.75 | 60 | 0.0% | Didn't hold up |
| QQQ 200-day SMA Trend | 13.6% | 306.2% | -25.8% | 0.86 | 56 | 84.7% | Mixed |
| Monthly Rebalance (SPY/AGG/GLD) | 9.4% | 169.8% | -16.5% | 1.11 | 131 | 0.0% | Mixed |
| Monthly Rebalance (All 6 ETFs) | 10.1% | 188.5% | -24.1% | 0.85 | 131 | 0.0% | Mixed |
| Fixed Mix 60/40 (SPY/AGG) | 8.9% | 156.4% | -21.5% | 0.84 | 131 | 0.0% | Mixed |

**Interpretation of results**

The evaluation demonstrates that historical investment performance depends on the selected asset, market conditions, portfolio composition, and risk characteristics.

Key observations:

- The SPY 200-day moving-average strategy did not outperform SPY buy-and-hold across the evaluated rolling five-year windows.
- The QQQ trend strategy achieved a higher historical CAGR than the SPY trend strategy. However, its results must be interpreted alongside QQQ buy-and-hold performance to isolate the contribution of the trend-following rule.
- Monthly rebalancing of SPY, AGG, and GLD produced a maximum drawdown of -16.5%, demonstrating a historical reduction in downside exposure relative to the SPY trend strategy.
- The fixed 60/40 allocation produced a different risk-return profile from equity-only strategies, illustrating the importance of evaluating both returns and drawdowns.
- No strategy should be considered universally superior based on one historical evaluation period.

The test period includes multiple market environments, including the 2020 market disruption and the 2022 market decline. Results from this period cannot establish how the strategies will perform in future conditions.

**Important:** The current benchmark configuration uses SPY buy-and-hold as a common comparison. Future evaluations should additionally compare each strategy against buy-and-hold of the same underlying assets.

### 6.2 Claim Parser Evaluation (50 Author-Written Claims)

| Parser | Testable Accuracy | Rule-Type Accuracy | Notes |
|---|---:|---:|---|
| Keyword parser (offline) | 100.0% (50/50) | 100.0% (50/50) | Regex and keyword rules |
| Naive baseline | 54.0% (27/50) | 54.0% (27/50) | Detects the presence of "average" |
| Gemini parser | Not evaluated | Not evaluated | No cached evaluation results available |

The current keyword parser successfully classified all 50 claims in its initial test dataset.

However, these results represent an initial controlled evaluation rather than demonstrated generalization to independently written investment claims.

A more rigorous evaluation will introduce:
- Independently authored claims.
- Held-out evaluation samples.
- Ambiguous and misleading natural-language statements.
- Different expressions describing equivalent investment rules.
- Claims that combine multiple strategies or contain missing parameters.

Parser performance should ultimately be reported using independently evaluated accuracy, precision, recall, F1-score, and a rule-type confusion matrix.

### 6.3 Red-Flag Detector Evaluation

| Detector | Precision | Recall | F1 | Accuracy |
|---|---:|---:|---:|---:|
| Rule-based detector (offline) | 100.0% | 100.0% | 100.0% | 100.0% |
| Naive baseline ("guaranteed" only) | 100.0% | 22.7% | 37.0% | 66.0% |

The rule-based detector identifies predefined potentially misleading expressions. The naive baseline demonstrates the limitations of relying on a single keyword.

**Evaluation limitation:** Both the parser and red-flag detector were developed using the same 50 author-written claims used for initial evaluation. Consequently, the reported results are in-sample sanity checks and should not be interpreted as independently validated real-world accuracy.

An independently authored, held-out dataset is necessary to establish generalization performance. The system's future evaluation will prioritize independent testing and more diverse claim language.

## 7. Limitations and Risks

Hype Check is designed to improve transparency in evaluating investment claims. However, several limitations remain.

- **Restricted strategy library:** The current parser supports a limited number of predefined investment strategies. Unsupported claims are classified as untestable rather than interpreted through unsupported assumptions.
- **Historical dependency:** Historical backtesting does not establish future performance.
- **Limited asset universe:** The evaluation uses six ETFs, and historical asset selection introduces potential survivorship and selection bias.
- **Transaction-cost simplification:** The engine includes transaction costs but does not fully model taxes, market impact, or slippage.
- **Cash assumptions:** Cash earns 0%, and the Sharpe ratio uses a 0% risk-free rate.
- **Benchmark limitations:** Common benchmarks may not provide a fair comparison for strategies using different underlying assets.
- **Limited evaluation period:** Results from a single out-of-sample period cannot represent all possible market environments.
- **Parser generalization:** Initial parser and red-flag detector scores are based on author-written claims and require independent validation.
- **AI limitations:** Generated explanations may oversimplify complex financial results. Numerical checks reduce the risk of incorrect numerical narration but do not guarantee perfect explanations.
- **Regulatory limitations:** Reviewer Mode is a screening aid, not a regulatory compliance or legal determination system.

Users should independently verify the interpreted investment rule, historical period, underlying assets, transaction costs, tax assumptions, and any claims involving guaranteed or risk-free returns.

## 8. Project Structure

```text
Hype-Check/
│
├── data/
│   ├── prices.csv
│   ├── sample_synthetic.csv
│   ├── claims_labeled.csv
│   └── data-notes
│
├── src/
│   ├── engine/
│   │   ├── data
│   │   ├── rules
│   │   ├── backtest
│   │   ├── metrics
│   │   └── stress
│   │
│   ├── parser/
│   │   ├── schema
│   │   ├── keyword-parser
│   │   ├── red-flags
│   │   ├── gemini-parser
│   │   └── csv
│   │
│   ├── explain/
│   │   ├── templates
│   │   └── numberGuard
│   │
│   └── ui/
│       ├── interface
│       ├── charts
│       ├── reviewer-mode
│       └── pdf-export
│
├── scripts/
│   └── evaluate.ts
│
├── results/
│   └── evaluation JSON outputs
│
├── tests/
│   └── unit tests
│
├── ATTRIBUTION.md
├── LIMITATIONS.md
└── README.md
```

The architecture separates the deterministic financial calculation engine, natural-language parsing, explanation generation, and user interface.

This separation ensures that optional AI services cannot directly modify backtest calculations or independently determine strategy verdicts.

## 9. Future Work

The next development phase focuses on improving the scientific validity, evaluation coverage, and practical usefulness of Hype Check.

**Backtesting improvements**
- Introduce same-asset buy-and-hold benchmarks.
- Add multiple walk-forward evaluation periods.
- Expand the historical ETF universe.
- Evaluate transaction-cost sensitivity at different cost levels.
- Include additional portfolio risk metrics and recovery-period analysis.

**Claim intelligence improvements**
- Build an independently authored investment-claim dataset.
- Introduce held-out parser evaluation.
- Evaluate Gemini parsing against the offline parser.
- Add more natural-language variations and ambiguous claims.
- Expand the supported strategy library.

**Reviewer Mode improvements**
- Add more detailed claim-level explanations.
- Introduce confidence and uncertainty indicators.
- Improve CSV validation and error reporting.
- Provide richer evaluation summaries and exportable reports.

**Research direction:** Develop a reproducible framework for evaluating the historical evidence, robustness, and language-level risk of investment claims rather than treating investment advice as automatically trustworthy.

## 10. Attribution

Hype Check uses publicly accessible historical financial data, open-source libraries, and optional AI-assisted development tools.

Data sources, software dependencies, AI tools, and applicable licences are documented in `ATTRIBUTION.md`.

Google AI Studio was used as an AI-assisted development resource.

All financial calculations, strategy evaluations, and verdicts are generated by the project's deterministic evaluation engine rather than delegated to an AI language model.

---

**Hype Check — Don't just believe an investing claim. Test the evidence.**
