import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Coins,
  Download,
  Edit3,
  HelpCircle,
  Landmark,
  Scale,
  ShieldAlert,
  Sliders,
  Volume2,
  VolumeX,
  XCircle,
} from 'lucide-react';
import {
  ASSET_METADATA,
  AssetSymbol,
  CashYieldMode,
  FullBacktestReport,
  PERIODS,
  PeriodId,
  RuleType,
  SUPPORTED_ASSETS,
  StrategyRule,
  TAX_PRESETS,
  TaxConfig,
  describeRulePlainEnglish,
  formatPct,
  normalizeRule,
} from '../engine/index.ts';
import { ReadingLevel, StructuredExplanation } from '../explain/template.ts';
import { ClaimParseResponse } from '../parser/schema.ts';
import { LensMascot } from './Brand.tsx';
import { GrowthChart, StressChart } from './Charts.tsx';
import { downloadResultPdf } from './pdfExport.ts';
import { TiltCard } from './TiltCard.tsx';

interface ResultPageProps {
  claimText: string;
  parseResult: ClaimParseResponse | null;
  activeRule: StrategyRule | null;
  report: FullBacktestReport | null;
  explanation: StructuredExplanation | null;
  period: PeriodId;
  costBps: number;
  cashYieldMode: CashYieldMode;
  taxConfig: TaxConfig;
  readingLevel: ReadingLevel;
  reduceMotion: boolean;
  onUpdateRule: (rule: StrategyRule) => void;
  onChangePeriod: (p: PeriodId) => void;
  onChangeCostBps: (bps: number) => void;
  onChangeCashYieldMode: (mode: CashYieldMode) => void;
  onChangeTaxConfig: (cfg: TaxConfig) => void;
  onChangeReadingLevel: (lvl: ReadingLevel) => void;
  onBackHome: () => void;
}

function useCountUp(target: number, reduceMotion: boolean, durationMs = 650): number {
  const [val, setVal] = useState(reduceMotion ? target : 0);

  useEffect(() => {
    if (reduceMotion) {
      setVal(target);
      return;
    }
    let frame = 0;
    const start = performance.now();
    const tick = (now: number) => {
      const p = Math.min(1, (now - start) / durationMs);
      const eased = 1 - Math.pow(1 - p, 3);
      setVal(target * eased);
      if (p < 1) {
        frame = requestAnimationFrame(tick);
      }
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [target, reduceMotion, durationMs]);

  return val;
}

export const ResultPage: React.FC<ResultPageProps> = ({
  claimText,
  parseResult,
  activeRule,
  report,
  explanation,
  period,
  costBps,
  cashYieldMode,
  taxConfig,
  readingLevel,
  reduceMotion,
  onUpdateRule,
  onChangePeriod,
  onChangeCostBps,
  onChangeCashYieldMode,
  onChangeTaxConfig,
  onChangeReadingLevel,
  onBackHome,
}) => {
  const [editingRule, setEditingRule] = useState(false);
  const [draftType, setDraftType] = useState<RuleType>(activeRule?.ruleType ?? 'trend');
  const [draftAssets, setDraftAssets] = useState<AssetSymbol[]>(activeRule?.assets ?? ['SPY']);
  const [draftSma, setDraftSma] = useState<number>(activeRule?.params.smaWindow ?? 200);
  const [draftWeights, setDraftWeights] = useState<Record<string, number>>(
    activeRule?.params.weights ?? { SPY: 60, AGG: 40 },
  );
  const [speaking, setSpeaking] = useState(false);

  useEffect(() => {
    if (!activeRule) return;
    setDraftType(activeRule.ruleType);
    setDraftAssets(activeRule.assets);
    setDraftSma(activeRule.params.smaWindow ?? 200);
    if (activeRule.params.weights) {
      const pctMap: Record<string, number> = {};
      for (const [k, v] of Object.entries(activeRule.params.weights)) {
        pctMap[k] = Math.round(v * 100);
      }
      setDraftWeights(pctMap);
    } else {
      setDraftWeights({ SPY: 60, AGG: 40 });
    }
  }, [activeRule]);

  useEffect(() => {
    return () => {
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, []);

  const animCagr = useCountUp((report?.strategy.metrics.cagr ?? 0) * 100, reduceMotion);
  const animTotal = useCountUp((report?.strategy.metrics.totalReturn ?? 0) * 100, reduceMotion);
  const animDd = useCountUp((report?.strategy.metrics.maxDrawdown ?? 0) * 100, reduceMotion);
  const animWin = useCountUp((report?.stressTest.vsSpy.winRate ?? 0) * 100, reduceMotion);

  if (!parseResult) {
    return (
      <div className="max-w-3xl mx-auto px-4 py-16 text-center space-y-4">
        <LensMascot mood="idle" size={84} className="mx-auto" />
        <h1 className="font-display text-2xl">No claim tested yet</h1>
        <p className="text-sm text-[var(--hc-muted)]">
          Head back to the home page and paste an investing claim to run a deterministic backtest.
        </p>
        <button
          type="button"
          onClick={onBackHome}
          className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[var(--hc-mint)] text-[#0B0F1A] font-semibold text-sm cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" aria-hidden="true" />
          Go to Home
        </button>
      </div>
    );
  }

  const toggleDraftAsset = (sym: AssetSymbol) => {
    if (draftType === 'trend') {
      setDraftAssets([sym]);
      return;
    }
    setDraftAssets((prev) => {
      if (prev.includes(sym)) {
        return prev.length > 1 ? prev.filter((a) => a !== sym) : prev;
      }
      return [...prev, sym];
    });
  };

  const applyDraftRule = (e: React.FormEvent) => {
    e.preventDefault();
    const rawWeights: Record<string, number> = {};
    if (draftType === 'fixed_mix') {
      for (const sym of draftAssets) {
        rawWeights[sym] = Math.max(1, Number(draftWeights[sym] ?? 50));
      }
    }
    const nextRule = normalizeRule({
      ruleType: draftType,
      assets: draftAssets,
      params:
        draftType === 'trend'
          ? { smaWindow: draftSma }
          : draftType === 'fixed_mix'
            ? { weights: rawWeights }
            : {},
    });
    onUpdateRule(nextRule);
    setEditingRule(false);
  };

  const handleReadAloud = () => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    if (speaking) {
      window.speechSynthesis.cancel();
      setSpeaking(false);
      return;
    }
    if (!report || !explanation) return;
    const text = `Hype Check verdict: ${report.verdict.verdict}. ${explanation.headline} What this means: ${explanation.whatThisMeans} What could go wrong: ${explanation.whatCouldGoWrong}`;
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(text);
    utter.rate = 0.98;
    utter.onend = () => setSpeaking(false);
    utter.onerror = () => setSpeaking(false);
    setSpeaking(true);
    window.speechSynthesis.speak(utter);
  };

  const verdict = report?.verdict.verdict;
  const verdictMeta =
    verdict === 'Held up'
      ? {
          color: 'var(--hc-mint)',
          bg: 'var(--hc-mint-bg)',
          Icon: CheckCircle2,
          mood: 'held_up' as const,
          stamp: 'HELD UP',
        }
      : verdict === "Didn't hold up"
        ? {
            color: 'var(--hc-coral)',
            bg: 'var(--hc-coral-bg)',
            Icon: XCircle,
            mood: 'failed' as const,
            stamp: "DIDN'T HOLD UP",
          }
        : {
            color: 'var(--hc-amber)',
            bg: 'var(--hc-amber-bg)',
            Icon: Scale,
            mood: 'mixed' as const,
            stamp: 'MIXED',
          };

  const redFlags = parseResult.redFlagDetails;

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8 space-y-6">
      {/* Top Action Strip */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          onClick={onBackHome}
          className="inline-flex items-center gap-1.5 text-sm font-medium text-[var(--hc-muted)] hover:text-[var(--hc-text)] cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" aria-hidden="true" />
          Test another claim
        </button>

        {report && explanation && (
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleReadAloud}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs sm:text-sm font-medium border border-[var(--hc-border)] bg-[var(--hc-surface)] hover:bg-[var(--hc-surface-2)] cursor-pointer"
            >
              {speaking ? (
                <VolumeX className="w-4 h-4 text-[var(--hc-coral)]" aria-hidden="true" />
              ) : (
                <Volume2 className="w-4 h-4 text-[var(--hc-violet)]" aria-hidden="true" />
              )}
              {speaking ? 'Stop reading' : 'Read this result aloud'}
            </button>
            <button
              type="button"
              onClick={() => downloadResultPdf(claimText, report, explanation, redFlags)}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs sm:text-sm font-semibold bg-[var(--hc-mint)] text-[#0B0F1A] hover:opacity-90 cursor-pointer"
            >
              <Download className="w-4 h-4" aria-hidden="true" />
              Download 1-page PDF
            </button>
          </div>
        )}
      </div>

      {/* Parsed-Rule Confirmation & Editable Panel */}
      <section className="comic-panel rounded-2xl p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-mono-num text-xs font-semibold px-2 py-0.5 rounded bg-[var(--hc-surface-2)] text-[var(--hc-muted)]">
                Confidence: {parseResult.parsed.confidence}
              </span>
            </div>
            <p className="text-xs text-[var(--hc-muted)]">Original claim: &ldquo;{claimText}&rdquo;</p>
            {activeRule ? (
              <p className="text-sm sm:text-base font-medium text-[var(--hc-text)]">
                <strong className="text-[var(--hc-mint)]">I understood:</strong>{' '}
                {describeRulePlainEnglish(activeRule)} <span className="text-[var(--hc-muted)]">Is that right?</span>
              </p>
            ) : (
              <p className="text-sm sm:text-base font-medium text-[var(--hc-amber)]">
                <strong>Untestable claim:</strong> {parseResult.parsed.untestableReason}
              </p>
            )}
          </div>

          <button
            type="button"
            onClick={() => setEditingRule((v) => !v)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs sm:text-sm font-medium border border-[var(--hc-border)] bg-[var(--hc-surface-2)] hover:border-[var(--hc-mint)] cursor-pointer shrink-0"
          >
            <Edit3 className="w-3.5 h-3.5" aria-hidden="true" />
            {editingRule ? 'Cancel edit' : activeRule ? 'Edit rule' : 'Test a supported rule instead'}
          </button>
        </div>

        {editingRule && (
          <form
            onSubmit={applyDraftRule}
            className="pt-4 border-t border-[var(--hc-border)] grid grid-cols-1 md:grid-cols-3 gap-4"
          >
            <div className="space-y-1.5">
              <label htmlFor="edit-rule-type" className="block text-xs font-semibold text-[var(--hc-muted)]">
                Rule Type
              </label>
              <select
                id="edit-rule-type"
                value={draftType}
                onChange={(e) => {
                  const next = e.target.value as RuleType;
                  setDraftType(next);
                  if (next === 'trend') setDraftAssets([draftAssets[0] ?? 'SPY']);
                  if (next !== 'trend' && draftAssets.length < 2) setDraftAssets(['SPY', 'AGG']);
                }}
                className="w-full rounded-lg border border-[var(--hc-border)] bg-[var(--hc-bg)] px-3 py-2 text-sm text-[var(--hc-text)]"
              >
                <option value="trend">Trend (N-day SMA vs Cash)</option>
                <option value="rebalance">Monthly Equal-Weight Rebalance</option>
                <option value="fixed_mix">Fixed Mix (Monthly Rebalance)</option>
              </select>
            </div>

            <div className="space-y-1.5">
              <span className="block text-xs font-semibold text-[var(--hc-muted)]">
                {draftType === 'trend' ? 'Choose 1 ETF' : 'Choose 2+ ETFs'}
              </span>
              <div className="flex flex-wrap gap-1.5">
                {SUPPORTED_ASSETS.map((sym) => {
                  const selected = draftAssets.includes(sym);
                  return (
                    <button
                      key={sym}
                      type="button"
                      onClick={() => toggleDraftAsset(sym)}
                      title={ASSET_METADATA[sym].name}
                      className={`px-2.5 py-1 rounded-md text-xs font-mono-num font-semibold border cursor-pointer ${
                        selected
                          ? 'bg-[var(--hc-mint)] text-[#0B0F1A] border-[var(--hc-mint)]'
                          : 'bg-[var(--hc-bg)] text-[var(--hc-muted)] border-[var(--hc-border)]'
                      }`}
                    >
                      {sym}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="space-y-1.5">
              {draftType === 'trend' && (
                <>
                  <label htmlFor="edit-sma" className="block text-xs font-semibold text-[var(--hc-muted)]">
                    Moving Average Window (days)
                  </label>
                  <input
                    id="edit-sma"
                    type="number"
                    min={5}
                    max={500}
                    value={draftSma}
                    onChange={(e) => setDraftSma(Number(e.target.value))}
                    className="w-full rounded-lg border border-[var(--hc-border)] bg-[var(--hc-bg)] px-3 py-2 text-sm font-mono-num text-[var(--hc-text)]"
                  />
                </>
              )}
              {draftType === 'fixed_mix' && (
                <div className="space-y-1.5">
                  <span className="block text-xs font-semibold text-[var(--hc-muted)]">
                    Target Weights (auto-normalized to 100%)
                  </span>
                  <div className="flex flex-wrap gap-2">
                    {draftAssets.map((sym) => (
                      <label key={sym} className="inline-flex items-center gap-1 text-xs font-mono-num">
                        <span>{sym}</span>
                        <input
                          type="number"
                          min={1}
                          max={100}
                          value={draftWeights[sym] ?? Math.round(100 / draftAssets.length)}
                          onChange={(e) =>
                            setDraftWeights((prev) => ({ ...prev, [sym]: Number(e.target.value) }))
                          }
                          className="w-16 rounded border border-[var(--hc-border)] bg-[var(--hc-bg)] px-2 py-1 text-xs font-mono-num"
                        />
                        <span>%</span>
                      </label>
                    ))}
                  </div>
                </div>
              )}
              {draftType === 'rebalance' && (
                <p className="text-xs text-[var(--hc-muted)] pt-5">
                  Monthly equal-weight ({(100 / Math.max(1, draftAssets.length)).toFixed(1)}% each).
                </p>
              )}
            </div>

            <div className="md:col-span-3 flex justify-end">
              <button
                type="submit"
                className="px-4 py-2 rounded-lg text-sm font-semibold bg-[var(--hc-mint)] text-[#0B0F1A] hover:opacity-90 cursor-pointer"
              >
                Apply & Re-run Backtest
              </button>
            </div>
          </form>
        )}
      </section>

      {/* Multilingual Red Flags Panel */}
      {redFlags.length > 0 && (
        <section
          aria-labelledby="red-flags-heading"
          className="comic-panel rounded-2xl p-5 border-[var(--hc-coral)] bg-[var(--hc-coral-bg)] space-y-3"
        >
          <div className="flex items-center gap-2">
            <ShieldAlert className="w-5 h-5 text-[var(--hc-coral)]" aria-hidden="true" />
            <h2 id="red-flags-heading" className="font-display text-lg text-[var(--hc-text)]">
              Consumer-Protection Red Flags Detected ({redFlags.length})
            </h2>
          </div>
          <ul className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {redFlags.map((flag) => (
              <li
                key={`${flag.language ?? 'en'}-${flag.id}`}
                className="rounded-xl p-3 bg-[var(--hc-surface)] border border-[var(--hc-border)] space-y-1"
              >
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="inline-block font-mono-num text-xs font-bold px-2 py-0.5 rounded bg-[var(--hc-coral-bg)] text-[var(--hc-coral)]">
                    Matched: &ldquo;{flag.phrase}&rdquo;
                  </span>
                  {flag.language && (
                    <span className="font-mono-num text-[10px] font-semibold uppercase px-1.5 py-0.5 rounded bg-[var(--hc-surface-2)] text-[var(--hc-muted)]">
                      {flag.language}
                    </span>
                  )}
                </div>
                <p className="text-xs sm:text-sm text-[var(--hc-muted)]">{flag.reason}</p>
              </li>
            ))}
          </ul>
        </section>
      )}

      {/* Untestable State */}
      {!report && (
        <section className="comic-panel rounded-2xl p-6 sm:p-8 space-y-4">
          <div className="flex items-start gap-4">
            <LensMascot mood="mixed" size={72} className="shrink-0" />
            <div className="space-y-2">
              <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-semibold bg-[var(--hc-amber-bg)] text-[var(--hc-amber)]">
                <HelpCircle className="w-3.5 h-3.5" aria-hidden="true" />
                Untestable Claim
              </div>
              <h2 className="font-display text-2xl">We cannot honestly backtest this claim</h2>
              <p className="text-sm sm:text-base text-[var(--hc-muted)] leading-relaxed">
                {parseResult.parsed.untestableReason}
              </p>
              <p className="text-sm text-[var(--hc-muted)]">
                Use &ldquo;Test a supported rule instead&rdquo; above if you want to explore a
                related ETF rule across SPY, QQQ, AGG, GLD, EFA, or VNQ.
              </p>
            </div>
          </div>
        </section>
      )}

      {/* Full Backtest Result View */}
      {report && explanation && (
        <>
          {/* Verdict Reveal Card */}
          <section
            key={`${report.rule.ruleType}-${report.periodId}-${report.costBps}-${report.cashYieldMode}-${report.verdict.verdict}`}
            className={`relative comic-panel rounded-2xl p-6 overflow-hidden ${
              reduceMotion ? '' : 'animate-impact-shake'
            }`}
          >
            <svg
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 w-full h-full opacity-[0.07]"
              viewBox="0 0 800 220"
              preserveAspectRatio="none"
            >
              {Array.from({ length: 18 }).map((_, i) => {
                const angle = (i / 18) * Math.PI * 2;
                const x2 = 140 + Math.cos(angle) * 900;
                const y2 = 110 + Math.sin(angle) * 450;
                return (
                  <line
                    key={i}
                    x1="140"
                    y1="110"
                    x2={x2}
                    y2={y2}
                    stroke={verdictMeta.color}
                    strokeWidth="2.5"
                  />
                );
              })}
            </svg>

            {!reduceMotion && (
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 rounded-2xl animate-impact-flash"
                style={{ border: `4px solid ${verdictMeta.color}` }}
              />
            )}

            <div className="relative z-10 grid grid-cols-1 lg:grid-cols-12 gap-6 items-center">
              <div className="lg:col-span-7 flex flex-col sm:flex-row items-start sm:items-center gap-5">
                <LensMascot mood={verdictMeta.mood} size={86} className="shrink-0" />
                <div className="space-y-2.5">
                  <div className="flex flex-wrap items-center gap-3">
                    <span
                      className={`inline-flex items-center gap-2 px-4 py-1.5 rounded-lg border-2 font-manga text-2xl sm:text-3xl tracking-wider ${
                        reduceMotion ? '' : 'animate-stamp-slam'
                      }`}
                      style={{
                        color: verdictMeta.color,
                        borderColor: verdictMeta.color,
                        backgroundColor: verdictMeta.bg,
                      }}
                    >
                      <verdictMeta.Icon className="w-6 h-6 shrink-0" aria-hidden="true" />
                      {verdictMeta.stamp}
                    </span>
                    <span className="font-mono-num text-xs px-2.5 py-1 rounded bg-[var(--hc-surface-2)] border border-[var(--hc-border)] text-[var(--hc-muted)]">
                      {report.periodLabel}
                    </span>
                  </div>
                  <p className="text-sm sm:text-base font-medium text-[var(--hc-text)]">
                    {report.verdict.summaryReason}
                  </p>
                </div>
              </div>

              <div className="lg:col-span-5 grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-2 gap-3">
                {[
                  { label: 'Rule CAGR', value: `${animCagr.toFixed(1)}%`, sub: `vs SPY ${formatPct(report.baselines.spy.metrics.cagr)}` },
                  { label: 'Total Return', value: `${animTotal.toFixed(1)}%`, sub: `$100 → $${report.strategy.metrics.endingValue.toFixed(0)}` },
                  { label: 'Max Drawdown', value: `${animDd.toFixed(1)}%`, sub: `vs SPY ${formatPct(report.baselines.spy.metrics.maxDrawdown)}` },
                  { label: 'Beat SPY (5y)', value: `${animWin.toFixed(1)}%`, sub: `${report.stressTest.vsSpy.wins}/${report.stressTest.windowCount} windows` },
                ].map((kpi) => (
                  <div
                    key={kpi.label}
                    className="rounded-xl p-3 bg-[var(--hc-surface-2)] border border-[var(--hc-border)]"
                  >
                    <p className="text-[11px] font-medium text-[var(--hc-muted)]">{kpi.label}</p>
                    <p className="font-mono-num text-xl font-bold text-[var(--hc-text)] mt-0.5">
                      {kpi.value}
                    </p>
                    <p className="font-mono-num text-[11px] text-[var(--hc-muted)]">{kpi.sub}</p>
                  </div>
                ))}
              </div>
            </div>

            {report.verdict.loweredDrawdownButLoweredReturn && (
              <div className="relative z-10 mt-5 rounded-xl p-3.5 border border-[var(--hc-amber)] bg-[var(--hc-amber-bg)] flex items-start gap-2.5 text-xs sm:text-sm">
                <AlertTriangle className="w-4 h-4 text-[var(--hc-amber)] shrink-0 mt-0.5" aria-hidden="true" />
                <p className="text-[var(--hc-text)]">
                  <strong>Risk-vs-return trade-off:</strong> This rule reduced maximum drawdown to{' '}
                  <span className="font-mono-num font-semibold">{formatPct(report.strategy.metrics.maxDrawdown)}</span>{' '}
                  (vs SPY <span className="font-mono-num font-semibold">{formatPct(report.baselines.spy.metrics.maxDrawdown)}</span>),
                  but also lowered annual return (<span className="font-mono-num font-semibold">{formatPct(report.strategy.metrics.cagr)}</span> vs{' '}
                  <span className="font-mono-num font-semibold">{formatPct(report.baselines.spy.metrics.cagr)}</span> CAGR).
                </p>
              </div>
            )}
          </section>

          {/* Controls Bar: Period, T-Bill Cash Yield Toggle, Cost, Tax Preset, Reading Level */}
          <section className="comic-panel-flat rounded-xl p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="flex flex-wrap items-center gap-3">
                <div className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--hc-muted)]">
                  <Sliders className="w-3.5 h-3.5" aria-hidden="true" />
                  Period:
                </div>
                <div className="inline-flex rounded-lg border border-[var(--hc-border)] bg-[var(--hc-bg)] p-0.5">
                  {(['test', 'development'] as PeriodId[]).map((pid) => (
                    <button
                      key={pid}
                      type="button"
                      onClick={() => onChangePeriod(pid)}
                      className={`px-3 py-1 rounded-md text-xs font-semibold cursor-pointer ${
                        period === pid
                          ? 'bg-[var(--hc-mint)] text-[#0B0F1A]'
                          : 'text-[var(--hc-muted)] hover:text-[var(--hc-text)]'
                      }`}
                    >
                      {PERIODS[pid].shortLabel}
                    </button>
                  ))}
                </div>

                {/* Explicit T-Bill Cash Yield Toggle alongside 0% baseline */}
                <div className="inline-flex items-center gap-1.5">
                  <Landmark className="w-3.5 h-3.5 text-[var(--hc-mint)]" aria-hidden="true" />
                  <span className="text-xs font-semibold text-[var(--hc-muted)]">Cash Yield:</span>
                  <div className="inline-flex rounded-lg border border-[var(--hc-border)] bg-[var(--hc-bg)] p-0.5">
                    <button
                      type="button"
                      onClick={() => onChangeCashYieldMode('zero')}
                      className={`px-2.5 py-1 rounded-md text-xs font-semibold cursor-pointer ${
                        cashYieldMode === 'zero'
                          ? 'bg-[var(--hc-mint)] text-[#0B0F1A]'
                          : 'text-[var(--hc-muted)] hover:text-[var(--hc-text)]'
                      }`}
                    >
                      0% Cash
                    </button>
                    <button
                      type="button"
                      onClick={() => onChangeCashYieldMode('tbill')}
                      className={`px-2.5 py-1 rounded-md text-xs font-semibold cursor-pointer ${
                        cashYieldMode === 'tbill'
                          ? 'bg-[var(--hc-mint)] text-[#0B0F1A]'
                          : 'text-[var(--hc-muted)] hover:text-[var(--hc-text)]'
                      }`}
                    >
                      3M T-Bill Proxy (BIL)
                    </button>
                  </div>
                </div>

                <label className="inline-flex items-center gap-2 text-xs text-[var(--hc-muted)]">
                  <span>Cost (bps):</span>
                  <input
                    type="number"
                    min={0}
                    max={100}
                    step={1}
                    value={costBps}
                    onChange={(e) => onChangeCostBps(Math.max(0, Math.min(100, Number(e.target.value))))}
                    className="w-16 rounded-md border border-[var(--hc-border)] bg-[var(--hc-bg)] px-2 py-1 text-xs font-mono-num text-[var(--hc-text)]"
                  />
                </label>
              </div>

              <div className="flex items-center gap-2">
                <span className="text-xs font-semibold text-[var(--hc-muted)]">Explanation:</span>
                <div className="inline-flex rounded-lg border border-[var(--hc-border)] bg-[var(--hc-bg)] p-0.5">
                  {(['simple', 'detailed'] as ReadingLevel[]).map((lvl) => (
                    <button
                      key={lvl}
                      type="button"
                      onClick={() => onChangeReadingLevel(lvl)}
                      className={`px-3 py-1 rounded-md text-xs font-semibold capitalize cursor-pointer ${
                        readingLevel === lvl
                          ? 'bg-[var(--hc-violet)] text-white'
                          : 'text-[var(--hc-muted)] hover:text-[var(--hc-text)]'
                      }`}
                    >
                      {lvl}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Tax-Drag Controls Row */}
            <div className="pt-3 border-t border-[var(--hc-border)]/70 flex flex-wrap items-center gap-3 text-xs">
              <span className="inline-flex items-center gap-1.5 font-semibold text-[var(--hc-muted)]">
                <Coins className="w-3.5 h-3.5 text-[var(--hc-amber)]" aria-hidden="true" />
                Tax-Drag Estimate:
              </span>
              {(['none', 'moderate', 'high'] as const).map((presetKey) => {
                const p = TAX_PRESETS[presetKey];
                const isSelected =
                  taxConfig.enabled === p.config.enabled &&
                  Math.abs(taxConfig.shortTermRate - p.config.shortTermRate) < 1e-4 &&
                  Math.abs(taxConfig.longTermRate - p.config.longTermRate) < 1e-4;
                return (
                  <button
                    key={presetKey}
                    type="button"
                    onClick={() => onChangeTaxConfig(p.config)}
                    className={`px-2.5 py-1 rounded-md font-semibold border cursor-pointer ${
                      isSelected
                        ? 'bg-[var(--hc-amber)] text-[#0B0F1A] border-[var(--hc-amber)]'
                        : 'bg-[var(--hc-bg)] text-[var(--hc-muted)] border-[var(--hc-border)]'
                    }`}
                  >
                    {p.label}
                  </button>
                );
              })}
              {taxConfig.enabled && (
                <div className="flex items-center gap-2 font-mono-num">
                  <label className="inline-flex items-center gap-1 text-[var(--hc-muted)]">
                    ST%:
                    <input
                      type="number"
                      min={0}
                      max={55}
                      value={Math.round(taxConfig.shortTermRate * 100)}
                      onChange={(e) =>
                        onChangeTaxConfig({
                          ...taxConfig,
                          shortTermRate: Math.max(0, Math.min(55, Number(e.target.value))) / 100,
                        })
                      }
                      className="w-14 rounded border border-[var(--hc-border)] bg-[var(--hc-bg)] px-1.5 py-0.5 text-[var(--hc-text)]"
                    />
                  </label>
                  <label className="inline-flex items-center gap-1 text-[var(--hc-muted)]">
                    LT%:
                    <input
                      type="number"
                      min={0}
                      max={40}
                      value={Math.round(taxConfig.longTermRate * 100)}
                      onChange={(e) =>
                        onChangeTaxConfig({
                          ...taxConfig,
                          longTermRate: Math.max(0, Math.min(40, Number(e.target.value))) / 100,
                        })
                      }
                      className="w-14 rounded border border-[var(--hc-border)] bg-[var(--hc-bg)] px-1.5 py-0.5 text-[var(--hc-text)]"
                    />
                  </label>
                </div>
              )}
            </div>
          </section>

          {/* Growth of $100 Chart */}
          <section className="comic-panel rounded-2xl p-5 sm:p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-display text-xl">Growth of $100 (Rule vs 3 Baselines)</h2>
              <span className="font-mono-num text-xs text-[var(--hc-muted)]">
                {report.startDate} to {report.endDate} • {report.costBps} bps •{' '}
                {cashYieldMode === 'tbill' ? '3M T-Bill Cash Proxy' : '0% Cash'}
              </span>
            </div>
            <GrowthChart report={report} reduceMotion={reduceMotion} />
          </section>

          {/* Metrics Comparison Table */}
          <section className="comic-panel rounded-2xl p-5 sm:p-6 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-display text-xl">Performance Metrics Table</h2>
              <span className="text-xs text-[var(--hc-muted)]">
                Sharpe (rf=0) • {cashYieldMode === 'tbill' ? 'Cash earns 3M T-bill proxy' : 'Cash earns 0%'}
              </span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-sm border-collapse">
                <thead>
                  <tr className="border-b border-[var(--hc-border)] text-left text-xs text-[var(--hc-muted)]">
                    <th className="py-2.5 pr-4 font-semibold">Strategy</th>
                    <th className="py-2.5 px-3 text-right font-semibold">End ($100)</th>
                    <th className="py-2.5 px-3 text-right font-semibold">Total Return</th>
                    <th className="py-2.5 px-3 text-right font-semibold">CAGR</th>
                    {taxConfig.enabled && (
                      <th className="py-2.5 px-3 text-right font-semibold text-[var(--hc-amber)]">
                        After-Tax CAGR
                      </th>
                    )}
                    <th className="py-2.5 px-3 text-right font-semibold">Ann. Vol</th>
                    <th className="py-2.5 px-3 text-right font-semibold">Sharpe</th>
                    <th className="py-2.5 px-3 text-right font-semibold">Max Drawdown</th>
                    <th className="py-2.5 pl-3 text-right font-semibold">Trades</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--hc-border)]/60">
                  {[
                    { sim: report.strategy, highlight: true },
                    { sim: report.baselines.spy, highlight: false },
                    { sim: report.baselines.equalWeight, highlight: false },
                    { sim: report.baselines.sixtyForty, highlight: false },
                  ].map(({ sim, highlight }) => (
                    <tr
                      key={sim.id}
                      className={highlight ? 'bg-[var(--hc-mint-bg)]/60 font-semibold' : ''}
                    >
                      <td className="py-3 pr-4 text-[var(--hc-text)]">
                        {sim.label}
                        {highlight && (
                          <span className="ml-2 text-[10px] font-mono-num uppercase px-1.5 py-0.5 rounded bg-[var(--hc-mint)] text-[#0B0F1A]">
                            Tested Rule
                          </span>
                        )}
                      </td>
                      <td className="py-3 px-3 text-right font-mono-num">
                        ${sim.metrics.endingValue.toFixed(2)}
                      </td>
                      <td className="py-3 px-3 text-right font-mono-num">
                        {formatPct(sim.metrics.totalReturn)}
                      </td>
                      <td className="py-3 px-3 text-right font-mono-num">
                        {formatPct(sim.metrics.cagr)}
                      </td>
                      {taxConfig.enabled && (
                        <td className="py-3 px-3 text-right font-mono-num text-[var(--hc-amber)]">
                          {formatPct(sim.taxSummary.afterTaxCagr)}
                        </td>
                      )}
                      <td className="py-3 px-3 text-right font-mono-num">
                        {formatPct(sim.metrics.annualizedVolatility)}
                      </td>
                      <td className="py-3 px-3 text-right font-mono-num">
                        {sim.metrics.sharpeRatio.toFixed(2)}
                      </td>
                      <td className="py-3 px-3 text-right font-mono-num text-[var(--hc-coral)]">
                        {formatPct(sim.metrics.maxDrawdown)}
                      </td>
                      <td className="py-3 pl-3 text-right font-mono-num">{sim.metrics.trades}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          {/* Tax-Drag & Transaction-Cost Sensitivity Matrix */}
          <section className="comic-panel rounded-2xl p-5 sm:p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="font-display text-xl">
                  Tax-Drag & Transaction-Cost Sensitivity
                </h2>
                <p className="text-xs sm:text-sm text-[var(--hc-muted)]">
                  Illustrative FIFO lot model distinguishing short-term (&lt; 1 year) vs long-term
                  (&ge; 1 year) realized capital gains across transaction cost tiers.
                </p>
              </div>
              {taxConfig.enabled && (
                <div className="flex flex-wrap gap-2 font-mono-num text-xs">
                  <span className="px-2.5 py-1 rounded bg-[var(--hc-amber-bg)] text-[var(--hc-amber)] font-semibold">
                    Est. Annual Tax Drag: {formatPct(report.strategy.taxSummary.annualTaxDragCagr)}
                  </span>
                  <span className="px-2.5 py-1 rounded bg-[var(--hc-surface-2)] text-[var(--hc-text)]">
                    ST Tax: ${report.strategy.taxSummary.shortTermTaxPaid.toFixed(2)} | LT Tax: $
                    {report.strategy.taxSummary.longTermTaxPaid.toFixed(2)}
                  </span>
                </div>
              )}
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-xs sm:text-sm border-collapse">
                <thead>
                  <tr className="border-b border-[var(--hc-border)] text-left text-[var(--hc-muted)]">
                    <th className="py-2 pr-3">Cost Tier</th>
                    <th className="py-2 px-3 text-right">Tax-Deferred CAGR (0%)</th>
                    <th className="py-2 px-3 text-right">Moderate After-Tax (24% ST / 15% LT)</th>
                    <th className="py-2 px-3 text-right">High Bracket (37% ST / 20% LT)</th>
                    <th className="py-2 pl-3 text-right">End $100 (Pre-Tax → Mod. After-Tax)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--hc-border)]/60 font-mono-num">
                  {report.sensitivityGrid.map((row) => (
                    <tr
                      key={row.costBps}
                      className={row.costBps === report.costBps ? 'bg-[var(--hc-surface-2)]/70 font-semibold' : ''}
                    >
                      <td className="py-2.5 pr-3 font-sans">
                        {row.costBps} bps {row.costBps === report.costBps ? '(Active)' : ''}
                      </td>
                      <td className="py-2.5 px-3 text-right">{formatPct(row.preTaxCagr)}</td>
                      <td className="py-2.5 px-3 text-right text-[var(--hc-amber)]">
                        {formatPct(row.moderateAfterTaxCagr)}
                      </td>
                      <td className="py-2.5 px-3 text-right text-[var(--hc-coral)]">
                        {formatPct(row.highBracketAfterTaxCagr)}
                      </td>
                      <td className="py-2.5 pl-3 text-right">
                        ${row.endingPreTax.toFixed(0)} → ${row.endingModerateAfterTax.toFixed(0)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          {/* Start-Date Stress Test Chart & Cards */}
          <section className="comic-panel rounded-2xl p-5 sm:p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="font-display text-xl">
                  Start-Date Stress Test (Rolling 5-Year Monthly Windows)
                </h2>
                <p className="text-xs sm:text-sm text-[var(--hc-muted)]">
                  Tests whether the rule only worked because of a lucky starting month.
                </p>
              </div>
              <span className="font-mono-num text-xs px-2.5 py-1 rounded bg-[var(--hc-surface-2)] border border-[var(--hc-border)]">
                {report.stressTest.windowCount} monthly windows
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              {[
                {
                  label: 'Beat SPY Buy & Hold',
                  value: `${(report.stressTest.vsSpy.winRate * 100).toFixed(1)}%`,
                  detail: `Median diff: ${formatPct(report.stressTest.vsSpy.medianDiff)}`,
                },
                {
                  label: 'Beat Equal-Weight B&H',
                  value: `${(report.stressTest.vsEqualWeight.winRate * 100).toFixed(1)}%`,
                  detail: `Median diff: ${formatPct(report.stressTest.vsEqualWeight.medianDiff)}`,
                },
                {
                  label: 'Beat 60/40 SPY/AGG',
                  value: `${(report.stressTest.vsSixtyForty.winRate * 100).toFixed(1)}%`,
                  detail: `Median diff: ${formatPct(report.stressTest.vsSixtyForty.medianDiff)}`,
                },
                {
                  label: 'Worst 5y Drawdown',
                  value: formatPct(report.stressTest.worstWindowDrawdown),
                  detail: report.stressTest.worstWindowStartDate
                    ? `Started ${report.stressTest.worstWindowStartDate}`
                    : 'Across windows',
                },
              ].map((card) => (
                <div
                  key={card.label}
                  className="rounded-xl p-3.5 bg-[var(--hc-surface-2)] border border-[var(--hc-border)]"
                >
                  <p className="text-xs text-[var(--hc-muted)]">{card.label}</p>
                  <p className="font-mono-num text-xl font-bold text-[var(--hc-text)] mt-1">
                    {card.value}
                  </p>
                  <p className="font-mono-num text-xs text-[var(--hc-muted)] mt-0.5">
                    {card.detail}
                  </p>
                </div>
              ))}
            </div>

            <StressChart report={report} />
          </section>

          {/* Plain-English Explainer Cards */}
          <section className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-display text-xl">Plain-English Breakdown</h2>
              <span className="inline-flex items-center gap-1.5 text-xs font-mono-num px-2.5 py-1 rounded-md border border-[var(--hc-mint)]/50 bg-[var(--hc-mint-bg)] text-[var(--hc-mint)]">
                <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                Narration checked against engine numbers
              </span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <TiltCard reduceMotion={reduceMotion} className="comic-panel rounded-2xl p-5 space-y-2">
                <h3 className="font-display text-base text-[var(--hc-mint)]">What this means</h3>
                <p className="text-sm text-[var(--hc-text)] leading-relaxed">
                  {explanation.whatThisMeans}
                </p>
              </TiltCard>
              <TiltCard reduceMotion={reduceMotion} className="comic-panel rounded-2xl p-5 space-y-2">
                <h3 className="font-display text-base text-[var(--hc-coral)]">What could go wrong</h3>
                <p className="text-sm text-[var(--hc-text)] leading-relaxed">
                  {explanation.whatCouldGoWrong}
                </p>
              </TiltCard>
              <TiltCard reduceMotion={reduceMotion} className="comic-panel rounded-2xl p-5 space-y-2">
                <h3 className="font-display text-base text-[var(--hc-violet)]">What to verify yourself</h3>
                <p className="text-sm text-[var(--hc-text)] leading-relaxed">
                  {explanation.whatToVerify}
                </p>
              </TiltCard>
            </div>
          </section>
        </>
      )}
    </div>
  );
};
