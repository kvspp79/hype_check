import React, { Suspense, lazy, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  Database,
  FileSpreadsheet,
  Globe,
  Search,
} from 'lucide-react';
import { RED_FLAG_LANGUAGES, RedFlagLanguage } from '../parser/redFlags.ts';
import { LensMascot } from './Brand.tsx';
import { TiltCard } from './TiltCard.tsx';
import { PageRoute } from './TopBar.tsx';

const Hero3D = lazy(() => import('./Hero3D.tsx'));

export const EXAMPLE_CLAIMS: Array<{ label: string; tag: string; text: string }> = [
  {
    label: 'SPY 200-Day Moving Average',
    tag: 'Trend',
    text: 'Hold SPY only when it is above its 200-day moving average, otherwise stay in cash.',
  },
  {
    label: 'QQQ 200-Day Trend + Hype Words',
    tag: 'Trend + Red Flags',
    text: 'Switching QQQ to cash below its 200-day moving average is a risk-free, guaranteed way to beat the market!',
  },
  {
    label: 'Equal-Weight Monthly Rebalance',
    tag: 'Rebalance',
    text: 'Rebalance monthly to equal weights across SPY, AGG, and GLD.',
  },
  {
    label: 'Classic 60/40 Portfolio',
    tag: 'Fixed Mix',
    text: 'Invest 60% in SPY and 40% in AGG, rebalanced monthly.',
  },
  {
    label: 'Multilingual Hype Claim (ES)',
    tag: 'Spanish Red Flags',
    text: 'Actúa ahora: esta estrategia es 100% segura, sin riesgo y duplica tu dinero con rendimiento garantizado.',
  },
];

interface HomePageProps {
  claimText: string;
  onClaimTextChange: (val: string) => void;
  language: RedFlagLanguage;
  onLanguageChange: (lang: RedFlagLanguage) => void;
  onSubmitClaim: (text: string) => void;
  isScanning: boolean;
  scanStatus: string;
  dataError: string | null;
  dataRangeLabel: string;
  reduceMotion: boolean;
  darkMode: boolean;
  onNavigate: (r: PageRoute) => void;
}

export const HomePage: React.FC<HomePageProps> = ({
  claimText,
  onClaimTextChange,
  language,
  onLanguageChange,
  onSubmitClaim,
  isScanning,
  scanStatus,
  dataError,
  dataRangeLabel,
  reduceMotion,
  darkMode,
  onNavigate,
}) => {
  const [inputError, setInputError] = useState<string | null>(null);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!claimText.trim()) {
      setInputError('Paste an investing claim or pick one of the examples below.');
      return;
    }
    setInputError(null);
    onSubmitClaim(claimText);
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8 sm:py-12 space-y-10">
      {dataError && (
        <div
          role="alert"
          className="comic-panel rounded-xl p-4 border-[var(--hc-coral)] bg-[var(--hc-coral-bg)] flex items-start gap-3"
        >
          <AlertCircle className="w-5 h-5 text-[var(--hc-coral)] shrink-0 mt-0.5" aria-hidden="true" />
          <div className="text-sm">
            <p className="font-semibold text-[var(--hc-text)]">Real Market Dataset Unavailable</p>
            <p className="text-[var(--hc-muted)] mt-0.5">{dataError}</p>
          </div>
        </div>
      )}

      {/* Hero Grid */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
        <div className="lg:col-span-7 space-y-5">
          <div className="flex flex-wrap items-center gap-2.5">
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-md text-xs font-mono-num border border-[var(--hc-border)] bg-[var(--hc-surface)] text-[var(--hc-muted)]">
              <Database className="w-3.5 h-3.5 text-[var(--hc-violet)]" aria-hidden="true" />
              {dataRangeLabel}
            </span>
          </div>

          <h1 className="font-display text-4xl sm:text-5xl lg:text-[3.4rem] tracking-tight text-[var(--hc-text)]">
            Paste an investing claim.{' '}
            <span className="text-[var(--hc-mint)]">See if it holds up.</span>
          </h1>

          <p className="text-base sm:text-lg text-[var(--hc-muted)] max-w-2xl leading-relaxed">
            Test investing claims against real historical ETF closes (2005–2025) with T-bill cash
            yield options, tax-drag & fee sensitivity, multilingual red-flag screening, and rolling
            5-year start-date stress tests.
          </p>

          {/* Main Claim Input Panel */}
          <form onSubmit={handleSubmit} className="comic-panel rounded-2xl p-4 sm:p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label htmlFor="claim-input" className="text-sm font-semibold text-[var(--hc-text)]">
                Investing Claim to Audit
              </label>
              <span className="text-xs text-[var(--hc-muted)]">
                ETFs: SPY, QQQ, AGG, GLD, EFA, VNQ
              </span>
            </div>

            <textarea
              id="claim-input"
              rows={3}
              value={claimText}
              onChange={(e) => {
                onClaimTextChange(e.target.value);
                if (inputError) setInputError(null);
              }}
              placeholder='e.g. "Hold SPY only when it is above its 200-day moving average, otherwise hold cash."'
              className="w-full rounded-xl border border-[var(--hc-border)] bg-[var(--hc-bg)] px-4 py-3 text-sm sm:text-base text-[var(--hc-text)] placeholder:text-[var(--hc-muted)]/70 focus:border-[var(--hc-mint)] resize-y"
            />

            {inputError && (
              <p role="alert" className="text-xs font-medium text-[var(--hc-coral)]">
                {inputError}
              </p>
            )}

            <div className="flex flex-wrap items-center justify-between gap-3">
              <label className="inline-flex items-center gap-2 text-xs text-[var(--hc-muted)]">
                <Globe className="w-3.5 h-3.5 text-[var(--hc-violet)]" aria-hidden="true" />
                <span>Red-flag dictionary:</span>
                <select
                  value={language}
                  onChange={(e) => onLanguageChange(e.target.value as RedFlagLanguage)}
                  aria-label="Red-flag language dictionary"
                  className="rounded-md border border-[var(--hc-border)] bg-[var(--hc-bg)] px-2 py-1 text-xs text-[var(--hc-text)]"
                >
                  {RED_FLAG_LANGUAGES.map((l) => (
                    <option key={l.code} value={l.code}>
                      {l.label}
                    </option>
                  ))}
                </select>
              </label>

              <button
                type="submit"
                disabled={isScanning}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl font-semibold text-sm sm:text-base bg-[var(--hc-mint)] text-[#0B0F1A] hover:opacity-90 disabled:opacity-60 cursor-pointer"
              >
                <Search className="w-4 h-4" aria-hidden="true" />
                {isScanning ? 'Scanning claim…' : 'Check this claim'}
                <ArrowRight className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>
          </form>

          {isScanning && (
            <div
              role="status"
              aria-live="polite"
              className="comic-panel-flat rounded-xl p-4 flex items-center gap-4 bg-[var(--hc-surface-2)]"
            >
              <LensMascot mood="scanning" size={56} />
              <div>
                <p className="font-display text-sm text-[var(--hc-mint)]">Lens is inspecting…</p>
                <p className="text-sm text-[var(--hc-text)] font-mono-num">{scanStatus}</p>
              </div>
            </div>
          )}
        </div>

        {/* Right: Lazy-loaded 3D Hero Visual */}
        <div className="lg:col-span-5">
          <div className="h-[270px] sm:h-[320px] comic-panel rounded-2xl p-2 bg-halftone">
            <Suspense
              fallback={
                <div className="w-full h-full rounded-xl bg-[var(--hc-surface-2)] flex items-center justify-center text-sm text-[var(--hc-muted)]">
                  Loading visual…
                </div>
              }
            >
              <Hero3D reduceMotion={reduceMotion} darkMode={darkMode} />
            </Suspense>
          </div>
          <p className="text-xs text-[var(--hc-muted)] mt-2 text-center">
            Interactive 3D market ribbon (auto-disables when Reduce Motion is enabled).
          </p>
        </div>
      </section>

      {/* Example Claims Strip */}
      <section aria-labelledby="examples-heading" className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h2 id="examples-heading" className="font-display text-lg sm:text-xl">
            Try an example claim
          </h2>
          <span className="text-xs text-[var(--hc-muted)]">Click any chip to test immediately</span>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
          {EXAMPLE_CLAIMS.map((ex) => (
            <button
              key={ex.label}
              type="button"
              onClick={() => {
                onClaimTextChange(ex.text);
                onSubmitClaim(ex.text);
              }}
              className="text-left p-3.5 rounded-xl border border-[var(--hc-border)] bg-[var(--hc-surface)] hover:border-[var(--hc-mint)] hover:bg-[var(--hc-surface-2)] transition-colors flex flex-col justify-between gap-2 cursor-pointer"
            >
              <div>
                <span className="inline-block font-mono-num text-[11px] font-semibold px-2 py-0.5 rounded bg-[var(--hc-surface-2)] text-[var(--hc-violet)] mb-1.5">
                  {ex.tag}
                </span>
                <p className="font-semibold text-sm text-[var(--hc-text)] leading-snug">
                  {ex.label}
                </p>
              </div>
              <p className="text-xs text-[var(--hc-muted)] line-clamp-2">{ex.text}</p>
            </button>
          ))}
        </div>
      </section>

      {/* Reviewer Mode Spotlight */}
      <section>
        <TiltCard reduceMotion={reduceMotion} className="comic-panel rounded-2xl p-6 flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
          <div className="space-y-1.5">
            <div className="inline-flex items-center gap-2 text-[var(--hc-violet)] font-semibold text-sm">
              <FileSpreadsheet className="w-5 h-5" aria-hidden="true" />
              Multilingual Reviewer Mode
            </div>
            <h3 className="font-display text-xl">Screen Batches in 5 Languages</h3>
            <p className="text-sm text-[var(--hc-muted)] leading-relaxed max-w-2xl">
              Upload CSVs of promotional copy in English, Spanish, French, German, or Hindi/Hinglish
              to flag hype wording, backtest rules with T-bill cash yield options, and export audit sheets.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('reviewer')}
            className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl font-semibold text-sm border border-[var(--hc-border)] bg-[var(--hc-surface-2)] text-[var(--hc-violet)] hover:border-[var(--hc-violet)] shrink-0 cursor-pointer"
          >
            Open Reviewer Mode <ArrowRight className="w-4 h-4" aria-hidden="true" />
          </button>
        </TiltCard>
      </section>
    </div>
  );
};
