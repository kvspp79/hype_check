import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  CashYieldMode,
  ENGINE_DEFAULTS,
  FullBacktestReport,
  PeriodId,
  PriceDataset,
  StrategyRule,
  TAX_PRESETS,
  TaxConfig,
  normalizeRule,
  parsePricesCsv,
  runBacktest,
} from './engine/index.ts';
import { ReadingLevel, StructuredExplanation, buildTemplateExplanation } from './explain/template.ts';
import { parseClaimWithKeywords } from './parser/keywordParser.ts';
import { RedFlagLanguage } from './parser/redFlags.ts';
import { ClaimParseResponse } from './parser/schema.ts';
import { HomePage } from './ui/HomePage.tsx';
import { ResultPage } from './ui/ResultPage.tsx';
import { ReviewerPage } from './ui/ReviewerPage.tsx';
import { StoryIntro } from './ui/StoryIntro.tsx';
import { PageRoute, TopBar } from './ui/TopBar.tsx';

interface ServerStatus {
  aiMode: boolean;
  realDataAvailable: boolean;
  syntheticDataAvailable: boolean;
  realDateRange: { start: string; end: string; rows: number } | null;
  syntheticDateRange: { start: string; end: string; rows: number } | null;
  dataError: string | null;
}

const URL_ROUTES = new Set<PageRoute>(['home', 'reviewer']);

function resolveRouteFromLocation(): PageRoute {
  const hash = window.location.hash.replace(/^#\/?/, '').trim();
  const path = window.location.pathname.replace(/^\/+|\/+$/g, '').trim();
  const raw = hash || path;
  if (!raw) return 'home';
  if (URL_ROUTES.has(raw as PageRoute)) {
    return raw as PageRoute;
  }
  return 'home';
}

export default function App() {
  const [route, setRoute] = useState<PageRoute>(() => resolveRouteFromLocation());
  const [darkMode, setDarkMode] = useState<boolean>(() => {
    const saved = localStorage.getItem('hc_theme');
    return saved ? saved === 'dark' : true;
  });
  const [reduceMotion, setReduceMotion] = useState<boolean>(() => {
    const saved = localStorage.getItem('hc_reduce_motion');
    if (saved !== null) return saved === 'true';
    return window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
  });
  const [largeText, setLargeText] = useState<boolean>(
    () => localStorage.getItem('hc_large_text') === 'true',
  );
  const [showStory, setShowStory] = useState<boolean>(
    () => localStorage.getItem('hc_story_seen') !== 'true',
  );

  // Server status & dataset state
  const [status, setStatus] = useState<ServerStatus>({
    aiMode: false,
    realDataAvailable: true,
    syntheticDataAvailable: false,
    realDateRange: null,
    syntheticDateRange: null,
    dataError: null,
  });
  const [useSynthetic, setUseSynthetic] = useState(false);
  const [dataset, setDataset] = useState<PriceDataset | null>(null);
  const [datasetError, setDatasetError] = useState<string | null>(null);

  // Client claim-checking state
  const [claimText, setClaimText] = useState('');
  const [language, setLanguage] = useState<RedFlagLanguage>('auto');
  const [isScanning, setIsScanning] = useState(false);
  const [scanStatus, setScanStatus] = useState('');
  const [parseResult, setParseResult] = useState<ClaimParseResponse | null>(null);
  const [activeRule, setActiveRule] = useState<StrategyRule | null>(null);
  const [period, setPeriod] = useState<PeriodId>(ENGINE_DEFAULTS.defaultPeriod);
  const [costBps, setCostBps] = useState<number>(ENGINE_DEFAULTS.defaultCostBps);
  const [cashYieldMode, setCashYieldMode] = useState<CashYieldMode>(
    ENGINE_DEFAULTS.defaultCashYieldMode,
  );
  const [taxConfig, setTaxConfig] = useState<TaxConfig>(TAX_PRESETS.none.config);
  const [readingLevel, setReadingLevel] = useState<ReadingLevel>('simple');
  const [aiNarration, setAiNarration] = useState<StructuredExplanation | null>(null);

  const navigate = useCallback((next: PageRoute) => {
    setRoute(next);
    window.location.hash = next === 'reviewer' ? '#reviewer' : '';
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, []);

  useEffect(() => {
    // Normalize any stale/unknown URL hash (including #result on refresh) cleanly back to root
    const hash = window.location.hash.replace(/^#\/?/, '').trim();
    if (hash && !URL_ROUTES.has(hash as PageRoute)) {
      window.history.replaceState(null, '', window.location.pathname || '/');
    }
    const onHashChange = () => {
      const hashNow = window.location.hash.replace(/^#\/?/, '').trim();
      if (hashNow === 'reviewer') {
        setRoute('reviewer');
      } else {
        setRoute((prev) => (prev === 'reviewer' ? 'home' : prev));
      }
    };
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', darkMode);
    localStorage.setItem('hc_theme', darkMode ? 'dark' : 'light');
  }, [darkMode]);

  useEffect(() => {
    document.documentElement.classList.toggle('reduce-motion', reduceMotion);
    localStorage.setItem('hc_reduce_motion', String(reduceMotion));
  }, [reduceMotion]);

  useEffect(() => {
    document.documentElement.classList.toggle('large-text', largeText);
    localStorage.setItem('hc_large_text', String(largeText));
  }, [largeText]);

  useEffect(() => {
    fetch('/api/status')
      .then((r) => r.json())
      .then((data: ServerStatus) => setStatus(data))
      .catch(() => {
        setStatus((prev) => ({ ...prev, aiMode: false }));
      });
  }, []);

  useEffect(() => {
    let cancelled = false;
    const kind = useSynthetic ? 'synthetic' : 'real';
    fetch(`/api/prices?dataset=${kind}`)
      .then(async (res) => {
        if (!res.ok) {
          const errJson = await res.json().catch(() => ({}));
          throw new Error(
            errJson.error ??
              'Market data file data/prices.csv is missing. Hype Check never fabricates real prices.',
          );
        }
        return res.text();
      })
      .then((csvText) => {
        if (cancelled) return;
        const parsed = parsePricesCsv(csvText, useSynthetic);
        setDataset(parsed);
        setDatasetError(null);
      })
      .catch((err) => {
        if (cancelled) return;
        setDataset(null);
        setDatasetError(err instanceof Error ? err.message : 'Failed to load market price CSV.');
      });

    return () => {
      cancelled = true;
    };
  }, [useSynthetic]);

  const report: FullBacktestReport | null = useMemo(() => {
    if (!dataset || !activeRule) return null;
    try {
      return runBacktest(dataset, activeRule, {
        period,
        costBps,
        cashYieldMode,
        taxConfig,
      });
    } catch {
      return null;
    }
  }, [dataset, activeRule, period, costBps, cashYieldMode, taxConfig]);

  const templateExplanation = useMemo(() => {
    if (!report) return null;
    return buildTemplateExplanation(report, readingLevel, parseResult?.redFlagDetails ?? []);
  }, [report, readingLevel, parseResult]);

  useEffect(() => {
    setAiNarration(null);
    if (!status.aiMode || !report) return;
    let cancelled = false;
    fetch('/api/narrate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        report,
        readingLevel,
        redFlags: parseResult?.redFlagDetails ?? [],
      }),
    })
      .then((r) => (r.ok ? r.json() : null))
      .then((data: StructuredExplanation | null) => {
        if (!cancelled && data && data.checkedAgainstEngine) {
          setAiNarration(data);
        }
      })
      .catch(() => {
        // Keep deterministic template explanation
      });

    return () => {
      cancelled = true;
    };
  }, [status.aiMode, report, readingLevel, parseResult]);

  const explanation = aiNarration ?? templateExplanation;

  const handleSubmitClaim = async (rawText: string) => {
    const trimmed = rawText.trim();
    if (!trimmed) return;
    setClaimText(trimmed);
    setIsScanning(true);
    setScanStatus('Reading the claim…');

    try {
      const wait = (ms: number) =>
        new Promise((resolve) => setTimeout(resolve, reduceMotion ? 0 : ms));

      await wait(140);
      setScanStatus('Building the rule…');

      let parsedResp: ClaimParseResponse;
      try {
        const res = await fetch('/api/parse', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ text: trimmed, language }),
        });
        if (!res.ok) throw new Error('Parse API unavailable');
        parsedResp = (await res.json()) as ClaimParseResponse;
      } catch {
        const offline = parseClaimWithKeywords(trimmed, language);
        parsedResp = {
          parsed: offline.parsed,
          redFlagDetails: offline.redFlagDetails,
          parserUsed: 'keyword',
          fallbackTriggered: true,
        };
      }

      setScanStatus('Testing 2015–2025…');
      await wait(160);

      setParseResult(parsedResp);
      if (parsedResp.parsed.testable && parsedResp.parsed.ruleType) {
        const normalized = normalizeRule({
          ruleType: parsedResp.parsed.ruleType,
          assets: parsedResp.parsed.assets,
          params: parsedResp.parsed.params as {
            smaWindow?: number;
            weights?: Record<string, number>;
          },
        });
        setActiveRule(normalized);
      } else {
        setActiveRule(null);
      }

      navigate('result');
    } finally {
      setIsScanning(false);
    }
  };

  const dataRangeLabel = useSynthetic
    ? 'SYNTHETIC TEST DATA'
    : dataset
      ? `Real CSV: ${dataset.startDate.slice(0, 4)}–${dataset.endDate.slice(0, 4)} (${dataset.rows.length.toLocaleString()} days)`
      : status.realDateRange
        ? `Real CSV: ${status.realDateRange.start.slice(0, 4)}–${status.realDateRange.end.slice(0, 4)}`
        : 'Checking dataset…';

  return (
    <div className="min-h-screen flex flex-col bg-[var(--hc-bg)] text-[var(--hc-text)]">
      {showStory && (
        <StoryIntro
          reduceMotion={reduceMotion}
          onClose={() => {
            setShowStory(false);
            localStorage.setItem('hc_story_seen', 'true');
          }}
        />
      )}

      <TopBar
        route={route}
        onNavigate={navigate}
        darkMode={darkMode}
        onToggleDark={() => setDarkMode((d) => !d)}
        reduceMotion={reduceMotion}
        onToggleReduceMotion={() => setReduceMotion((m) => !m)}
        largeText={largeText}
        onToggleLargeText={() => setLargeText((l) => !l)}
        useSynthetic={useSynthetic}
        onToggleSynthetic={() => setUseSynthetic((s) => !s)}
        syntheticAvailable={status.syntheticDataAvailable}
        onOpenStory={() => setShowStory(true)}
      />

      <main className="flex-1 bg-halftone">
        {(route === 'home' || (route === 'result' && !parseResult)) && (
          <HomePage
            claimText={claimText}
            onClaimTextChange={setClaimText}
            language={language}
            onLanguageChange={setLanguage}
            onSubmitClaim={handleSubmitClaim}
            isScanning={isScanning}
            scanStatus={scanStatus}
            dataError={datasetError ?? status.dataError}
            dataRangeLabel={dataRangeLabel}
            reduceMotion={reduceMotion}
            darkMode={darkMode}
            onNavigate={navigate}
          />
        )}

        {route === 'result' && parseResult && (
          <ResultPage
            claimText={claimText}
            parseResult={parseResult}
            activeRule={activeRule}
            report={report}
            explanation={explanation}
            period={period}
            costBps={costBps}
            cashYieldMode={cashYieldMode}
            taxConfig={taxConfig}
            readingLevel={readingLevel}
            reduceMotion={reduceMotion}
            onUpdateRule={(next) => setActiveRule(next)}
            onChangePeriod={setPeriod}
            onChangeCostBps={setCostBps}
            onChangeCashYieldMode={setCashYieldMode}
            onChangeTaxConfig={setTaxConfig}
            onChangeReadingLevel={setReadingLevel}
            onBackHome={() => navigate('home')}
          />
        )}

        {route === 'reviewer' && <ReviewerPage useSynthetic={useSynthetic} />}
      </main>

      <footer className="border-t border-[var(--hc-border)] bg-[var(--hc-surface)] py-5 px-4 sm:px-6 text-xs text-[var(--hc-muted)]">
        <div className="max-w-7xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-4">
          <p className="font-semibold text-[var(--hc-text)]">Hype Check</p>
          <div className="flex flex-wrap items-center gap-4">
            <button type="button" onClick={() => navigate('home')} className="hover:text-[var(--hc-text)] cursor-pointer">
              Client
            </button>
            <button type="button" onClick={() => navigate('reviewer')} className="hover:text-[var(--hc-text)] cursor-pointer">
              Reviewer
            </button>
            <button type="button" onClick={() => setShowStory(true)} className="hover:text-[var(--hc-mint)] cursor-pointer">
              Story Intro
            </button>
          </div>
        </div>
      </footer>
    </div>
  );
}
