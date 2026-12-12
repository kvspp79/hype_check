# Limitations

**Backtested results are not predictions. Not financial advice.**

Hype Check is designed for financial literacy and consumer-protection triage. Users and reviewers should understand the following explicit limitations:

1. **Backtests are not predictions:** Historical performance over 2005–2014 (Development) and 2015–2025 (Test) reflects specific macroeconomic, inflation, and interest-rate regimes that may not repeat.
2. **No taxes modeled:** Strategy turnover from moving-average switches or monthly rebalancing can trigger short-term or long-term capital gains taxes in taxable accounts, reducing real-world after-tax returns.
3. **Simplified transaction-cost model:** Trading costs default to 5 basis points per unit of risky-asset turnover (user-editable). Real execution involves variable bid-ask spreads, liquidity shocks, and slippage—especially during market sell-offs.
4. **Cash earns 0%:** When a trend-following rule holds cash, the engine credits 0% return rather than Treasury bill yields. During high-interest-rate regimes, this understates cash returns relative to T-bills.
5. **Fixed six-ETF universe & survivorship bias:** The dataset contains only six large, liquid, surviving US-listed ETFs (`SPY`, `QQQ`, `AGG`, `GLD`, `EFA`, `VNQ`). It excludes failed or delisted funds, individual equities, fixed-income ladders, options, futures, and cryptocurrencies.
6. **Narrow rules menu:** Only three transparent rules (`trend` SMA vs cash, monthly equal-weight `rebalance`, and monthly `fixed_mix`) are supported. Claims outside this menu are marked untestable rather than approximated inaccurately.
7. **Parser & red-flag errors:** Both the offline keyword parser and the optional Gemini parser can misread sarcasm, ambiguous phrasing, or nested clauses. Always inspect and confirm the plain-English rule before interpreting results.
8. **Reviewer Mode is a screening aid only:** Batch screening accelerates triage for consumer-protection teams, but a qualified human reviewer must make every final judgment after reviewing full ad context and legal disclosures.
9. **Synthetic test dataset warning:** `data/sample_synthetic.csv` is purely artificial and intended solely to verify UI rendering and the `"SYNTHETIC DATA - NOT REAL"` banner.
10. **Hand-crafted labelled benchmark:** `data/claims_labeled.csv` contains 50 illustrative claims written for parser/red-flag testing, not quotes from real individuals or verified regulatory complaints.
