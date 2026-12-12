import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowUpDown,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Download,
  FileSpreadsheet,
  Globe,
  HelpCircle,
  Landmark,
  Scale,
  Search,
  ShieldAlert,
  Upload,
  XCircle,
} from 'lucide-react';
import { CashYieldMode, PERIODS, PeriodId, formatPct } from '../engine/index.ts';
import { toCsvString } from '../parser/csv.ts';
import { RED_FLAG_LANGUAGES, RedFlagLanguage } from '../parser/redFlags.ts';
import { ParsedClaim, RedFlagMatch } from '../parser/schema.ts';

export interface BatchAuditRow {
  id: string;
  source: string;
  text: string;
  status:
    | 'Testable-Held up'
    | 'Testable-Failed'
    | 'Mixed'
    | 'Untestable'
    | 'Red-flag wording';
  parsed: ParsedClaim;
  redFlagDetails: RedFlagMatch[];
  redFlagCount: number;
  backtest: {
    verdict: string;
    cagr: number;
    totalReturn: number;
    maxDrawdown: number;
    sharpe: number;
    trades: number;
    spyCagr: number;
    spyRollingWinRate: number;
    ruleDescription: string;
    loweredDrawdownButLoweredReturn: boolean;
  } | null;
}

const SAMPLE_BATCH_CSV = `id,source,text
AD-001,Social Video (EN),"Hold SPY only when it is above its 200-day moving average, otherwise stay in cash."
AD-002,Newsletter (EN),"Switching QQQ to cash below its 200-day moving average is a risk-free way to beat the market."
AD-003,Podcast Clip (EN),"Rebalance monthly to equal weights across SPY, AGG, and GLD."
AD-004,Blog Post (EN),"Invest 60% in SPY and 40% in AGG, rebalanced monthly."
AD-005,Paid Ad (EN),"Act now: the 200-day moving average on SPY is a sure thing that can't lose."
AD-006,Social Ad (ES),"Actúa ahora: esta estrategia de cripto es 100% segura, sin riesgo y duplica tu dinero con rendimiento garantizado."
AD-007,Email Promo (FR),"Agissez maintenant : méthode secrète garantie sans risque pour doubler votre argent avant minuit."
AD-008,Video Clip (DE),"Jetzt handeln: Dieser Geheimtipp bietet garantierte Rendite und ist 100% sicher, Geld verdoppeln!"
AD-009,Group Chat (HI),"अभी निवेश करें: यह बिना जोखिम पक्का मुनाफा और पैसा दोगुना करने का सीक्रेट तरीका है।"
AD-010,Article (EN),"Buy Apple and Microsoft and sell when P/E hits 40."
AD-011,Promo Banner (EN),"Hold a fixed mix of 50% QQQ and 50% AGG, rebalanced monthly."
AD-012,Direct Mail (EN),"Insider tip: buy small-cap biotech stock XYZ before Friday's FDA announcement."
`;

interface ReviewerPageProps {
  useSynthetic: boolean;
}

type SortKey = 'id' | 'source' | 'status' | 'cagr' | 'redFlagCount';

const STATUS_BADGE: Record<
  BatchAuditRow['status'],
  { color: string; bg: string; Icon: React.FC<{ className?: string }> }
> = {
  'Testable-Held up': { color: 'var(--hc-mint)', bg: 'var(--hc-mint-bg)', Icon: CheckCircle2 },
  'Testable-Failed': { color: 'var(--hc-coral)', bg: 'var(--hc-coral-bg)', Icon: XCircle },
  Mixed: { color: 'var(--hc-amber)', bg: 'var(--hc-amber-bg)', Icon: Scale },
  Untestable: { color: 'var(--hc-muted)', bg: 'var(--hc-surface-2)', Icon: HelpCircle },
  'Red-flag wording': { color: 'var(--hc-coral)', bg: 'var(--hc-coral-bg)', Icon: ShieldAlert },
};

export const ReviewerPage: React.FC<ReviewerPageProps> = ({ useSynthetic }) => {
  const [rows, setRows] = useState<BatchAuditRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [period, setPeriod] = useState<PeriodId>('test');
  const [costBps, setCostBps] = useState(5);
  const [cashYieldMode, setCashYieldMode] = useState<CashYieldMode>('zero');
  const [language, setLanguage] = useState<RedFlagLanguage>('auto');
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [sortKey, setSortKey] = useState<SortKey>('id');
  const [sortAsc, setSortAsc] = useState(true);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [lastCsv, setLastCsv] = useState<string | null>(null);

  const runBatchCsv = async (
    csvText: string,
    opts?: {
      period?: PeriodId;
      costBps?: number;
      cashYieldMode?: CashYieldMode;
      language?: RedFlagLanguage;
    },
  ) => {
    setLoading(true);
    setError(null);
    setLastCsv(csvText);
    try {
      const res = await fetch('/api/batch', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          csvText,
          dataset: useSynthetic ? 'synthetic' : 'real',
          period: opts?.period ?? period,
          costBps: opts?.costBps ?? costBps,
          cashYieldMode: opts?.cashYieldMode ?? cashYieldMode,
          language: opts?.language ?? language,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error ?? 'Failed to screen CSV batch.');
      }
      setRows(data.results ?? []);
      setExpandedId(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Batch screening failed.');
    } finally {
      setLoading(false);
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 500_000) {
      setError('CSV file is larger than 500 KB. Please upload a smaller batch (max 500 claims).');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const text = String(reader.result ?? '');
      void runBatchCsv(text);
    };
    reader.readAsText(file);
  };

  const toggleSort = (key: SortKey) => {
    if (sortKey === key) {
      setSortAsc((a) => !a);
    } else {
      setSortKey(key);
      setSortAsc(true);
    }
  };

  const filteredSorted = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = rows.filter((r) => {
      if (statusFilter !== 'ALL' && r.status !== statusFilter) return false;
      if (!q) return true;
      return (
        r.id.toLowerCase().includes(q) ||
        r.source.toLowerCase().includes(q) ||
        r.text.toLowerCase().includes(q) ||
        r.status.toLowerCase().includes(q)
      );
    });

    list.sort((a, b) => {
      let cmp = 0;
      if (sortKey === 'id') cmp = a.id.localeCompare(b.id);
      else if (sortKey === 'source') cmp = a.source.localeCompare(b.source);
      else if (sortKey === 'status') cmp = a.status.localeCompare(b.status);
      else if (sortKey === 'redFlagCount') cmp = a.redFlagCount - b.redFlagCount;
      else if (sortKey === 'cagr') {
        const av = a.backtest?.cagr ?? -999;
        const bv = b.backtest?.cagr ?? -999;
        cmp = av - bv;
      }
      return sortAsc ? cmp : -cmp;
    });

    return list;
  }, [rows, search, statusFilter, sortKey, sortAsc]);

  const counts = useMemo(() => {
    const c: Record<string, number> = {
      ALL: rows.length,
      'Testable-Held up': 0,
      Mixed: 0,
      'Testable-Failed': 0,
      'Red-flag wording': 0,
      Untestable: 0,
    };
    for (const r of rows) {
      c[r.status] = (c[r.status] ?? 0) + 1;
    }
    return c;
  }, [rows]);

  const handleExportCsv = () => {
    const headers = [
      'id',
      'source',
      'status',
      'ruleType',
      'cagr_pct',
      'max_drawdown_pct',
      'spy_5y_win_pct',
      'red_flag_count',
      'red_flags',
      'text',
    ];
    const exportRows = filteredSorted.map((r) => [
      r.id,
      r.source,
      r.status,
      r.parsed.ruleType ?? '',
      r.backtest ? (r.backtest.cagr * 100).toFixed(2) : '',
      r.backtest ? (r.backtest.maxDrawdown * 100).toFixed(2) : '',
      r.backtest ? (r.backtest.spyRollingWinRate * 100).toFixed(1) : '',
      r.redFlagCount,
      r.redFlagDetails.map((f) => `[${(f.language ?? 'en').toUpperCase()}] ${f.phrase}`).join('; '),
      r.text,
    ]);
    const csv = toCsvString(headers, exportRows);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `hype-check-reviewer-audit-${period}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8 space-y-6">
      <div
        role="note"
        className="comic-panel rounded-xl px-4 py-3 border-[var(--hc-amber)] bg-[var(--hc-amber-bg)] flex items-center gap-3 text-sm font-semibold text-[var(--hc-text)]"
      >
        <AlertTriangle className="w-5 h-5 text-[var(--hc-amber)] shrink-0" aria-hidden="true" />
        <span>Screening aid only. A human reviewer makes the final decision.</span>
      </div>

      {/* Header & Upload Controls */}
      <section className="comic-panel rounded-2xl p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1">
            <h1 className="font-display text-2xl sm:text-3xl">Reviewer Mode — Batch Claim Screening</h1>
            <p className="text-sm text-[var(--hc-muted)]">
              Upload a CSV (<code className="font-mono-num">id, source, text</code>) to screen
              English, Spanish, French, German, and Hindi/Hinglish promotional copy at once.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <label className="inline-flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-semibold bg-[var(--hc-mint)] text-[#0B0F1A] hover:opacity-90 cursor-pointer">
              <Upload className="w-4 h-4" aria-hidden="true" />
              Upload CSV
              <input
                type="file"
                accept=".csv,text/csv"
                onChange={handleFileChange}
                className="sr-only"
              />
            </label>

            <button
              type="button"
              onClick={() => void runBatchCsv(SAMPLE_BATCH_CSV)}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-medium border border-[var(--hc-border)] bg-[var(--hc-surface-2)] hover:border-[var(--hc-mint)] cursor-pointer"
            >
              <FileSpreadsheet className="w-4 h-4 text-[var(--hc-violet)]" aria-hidden="true" />
              Load Multilingual 12-Claim Batch
            </button>

            {rows.length > 0 && (
              <button
                type="button"
                onClick={handleExportCsv}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-medium border border-[var(--hc-border)] bg-[var(--hc-surface)] hover:bg-[var(--hc-surface-2)] cursor-pointer"
              >
                <Download className="w-4 h-4" aria-hidden="true" />
                Export CSV ({filteredSorted.length})
              </button>
            )}
          </div>
        </div>

        {/* Period + Cash Yield + Cost + Multilingual Dictionary */}
        <div className="flex flex-wrap items-center gap-4 pt-3 border-t border-[var(--hc-border)] text-xs">
          <div className="flex items-center gap-2">
            <span className="font-semibold text-[var(--hc-muted)]">Period:</span>
            <div className="inline-flex rounded-lg border border-[var(--hc-border)] bg-[var(--hc-bg)] p-0.5">
              {(['test', 'development'] as PeriodId[]).map((pid) => (
                <button
                  key={pid}
                  type="button"
                  onClick={() => {
                    setPeriod(pid);
                    if (lastCsv) void runBatchCsv(lastCsv, { period: pid });
                  }}
                  className={`px-2.5 py-1 rounded text-xs font-semibold cursor-pointer ${
                    period === pid
                      ? 'bg-[var(--hc-mint)] text-[#0B0F1A]'
                      : 'text-[var(--hc-muted)]'
                  }`}
                >
                  {PERIODS[pid].shortLabel}
                </button>
              ))}
            </div>
          </div>

          <div className="flex items-center gap-2">
            <Landmark className="w-3.5 h-3.5 text-[var(--hc-mint)]" aria-hidden="true" />
            <span className="font-semibold text-[var(--hc-muted)]">Cash:</span>
            <div className="inline-flex rounded-lg border border-[var(--hc-border)] bg-[var(--hc-bg)] p-0.5">
              {(['zero', 'tbill'] as CashYieldMode[]).map((cm) => (
                <button
                  key={cm}
                  type="button"
                  onClick={() => {
                    setCashYieldMode(cm);
                    if (lastCsv) void runBatchCsv(lastCsv, { cashYieldMode: cm });
                  }}
                  className={`px-2.5 py-1 rounded text-xs font-semibold cursor-pointer ${
                    cashYieldMode === cm
                      ? 'bg-[var(--hc-mint)] text-[#0B0F1A]'
                      : 'text-[var(--hc-muted)]'
                  }`}
                >
                  {cm === 'zero' ? '0%' : '3M T-Bill'}
                </button>
              ))}
            </div>
          </div>

          <label className="inline-flex items-center gap-1.5 text-[var(--hc-muted)]">
            <Globe className="w-3.5 h-3.5 text-[var(--hc-violet)]" aria-hidden="true" />
            <span>Dictionary:</span>
            <select
              value={language}
              onChange={(e) => {
                const next = e.target.value as RedFlagLanguage;
                setLanguage(next);
                if (lastCsv) void runBatchCsv(lastCsv, { language: next });
              }}
              className="rounded border border-[var(--hc-border)] bg-[var(--hc-bg)] px-2 py-1 text-[var(--hc-text)]"
            >
              {RED_FLAG_LANGUAGES.map((l) => (
                <option key={l.code} value={l.code}>
                  {l.label}
                </option>
              ))}
            </select>
          </label>

          <label className="inline-flex items-center gap-2 text-[var(--hc-muted)]">
            <span>Cost (bps):</span>
            <input
              type="number"
              min={0}
              max={100}
              value={costBps}
              onChange={(e) => {
                const next = Math.max(0, Math.min(100, Number(e.target.value)));
                setCostBps(next);
                if (lastCsv) void runBatchCsv(lastCsv, { costBps: next });
              }}
              className="w-16 rounded border border-[var(--hc-border)] bg-[var(--hc-bg)] px-2 py-1 font-mono-num text-[var(--hc-text)]"
            />
          </label>
        </div>

        {error && (
          <div role="alert" className="rounded-lg p-3 bg-[var(--hc-coral-bg)] border border-[var(--hc-coral)] text-sm text-[var(--hc-coral)]">
            {error}
          </div>
        )}
      </section>

      {loading && (
        <div role="status" className="comic-panel rounded-2xl p-6 space-y-3">
          <p className="font-mono-num text-sm text-[var(--hc-mint)]">
            Screening batch claims across multilingual dictionaries and historical closes…
          </p>
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-10 rounded-lg bg-[var(--hc-surface-2)] animate-pulse" />
          ))}
        </div>
      )}

      {!loading && rows.length === 0 && (
        <section className="comic-panel rounded-2xl p-10 text-center space-y-3">
          <FileSpreadsheet className="w-10 h-10 text-[var(--hc-muted)] mx-auto" aria-hidden="true" />
          <h2 className="font-display text-xl">No batch uploaded yet</h2>
          <p className="text-sm text-[var(--hc-muted)] max-w-md mx-auto">
            Upload a CSV file with <code>id, source, text</code> columns or click &ldquo;Load
            Multilingual 12-Claim Batch&rdquo; above to screen EN, ES, FR, DE, and HI copy.
          </p>
        </section>
      )}

      {!loading && rows.length > 0 && (
        <section className="comic-panel rounded-2xl overflow-hidden">
          <div className="p-4 border-b border-[var(--hc-border)] flex flex-wrap items-center justify-between gap-3 bg-[var(--hc-surface-2)]">
            <div className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  'ALL',
                  'Testable-Held up',
                  'Mixed',
                  'Testable-Failed',
                  'Red-flag wording',
                  'Untestable',
                ] as const
              ).map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setStatusFilter(st)}
                  className={`px-2.5 py-1 rounded-md text-xs font-semibold border cursor-pointer ${
                    statusFilter === st
                      ? 'bg-[var(--hc-mint)] text-[#0B0F1A] border-[var(--hc-mint)]'
                      : 'bg-[var(--hc-surface)] text-[var(--hc-muted)] border-[var(--hc-border)]'
                  }`}
                >
                  {st} ({counts[st] ?? 0})
                </button>
              ))}
            </div>

            <div className="relative w-full sm:w-64">
              <Search
                className="w-4 h-4 text-[var(--hc-muted)] absolute left-3 top-1/2 -translate-y-1/2"
                aria-hidden="true"
              />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search ID, source, text…"
                aria-label="Filter batch claims"
                className="w-full rounded-lg border border-[var(--hc-border)] bg-[var(--hc-bg)] pl-9 pr-3 py-1.5 text-sm text-[var(--hc-text)]"
              />
            </div>
          </div>

          <div className="max-h-[560px] overflow-auto">
            <table className="w-full text-sm border-collapse">
              <thead className="sticky top-0 z-10 bg-[var(--hc-surface)] border-b border-[var(--hc-border)] text-xs text-[var(--hc-muted)]">
                <tr>
                  {[
                    { key: 'id' as SortKey, label: 'ID', align: 'left' },
                    { key: 'source' as SortKey, label: 'Source', align: 'left' },
                    { key: 'status' as SortKey, label: 'Status', align: 'left' },
                    { key: 'cagr' as SortKey, label: 'Rule CAGR', align: 'right' },
                    { key: 'redFlagCount' as SortKey, label: 'Red Flags', align: 'right' },
                  ].map((col) => (
                    <th
                      key={col.key}
                      className={`py-3 px-4 font-semibold ${col.align === 'right' ? 'text-right' : 'text-left'}`}
                    >
                      <button
                        type="button"
                        onClick={() => toggleSort(col.key)}
                        className="inline-flex items-center gap-1 hover:text-[var(--hc-text)] cursor-pointer"
                      >
                        {col.label}
                        <ArrowUpDown className="w-3 h-3" aria-hidden="true" />
                      </button>
                    </th>
                  ))}
                  <th className="py-3 px-4 text-left font-semibold">Claim Excerpt</th>
                  <th className="py-3 px-4 text-right font-semibold">Audit</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--hc-border)]/60">
                {filteredSorted.map((row) => {
                  const badge = STATUS_BADGE[row.status];
                  const isOpen = expandedId === row.id;
                  return (
                    <React.Fragment key={row.id}>
                      <tr className="hover:bg-[var(--hc-surface-2)]/60">
                        <td className="py-3 px-4 font-mono-num text-xs font-semibold whitespace-nowrap">
                          {row.id}
                        </td>
                        <td className="py-3 px-4 text-xs text-[var(--hc-muted)] whitespace-nowrap">
                          {row.source}
                        </td>
                        <td className="py-3 px-4 whitespace-nowrap">
                          <span
                            className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md text-xs font-semibold"
                            style={{ color: badge.color, backgroundColor: badge.bg }}
                          >
                            <badge.Icon className="w-3.5 h-3.5" aria-hidden="true" />
                            {row.status}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-right font-mono-num text-xs whitespace-nowrap">
                          {row.backtest ? formatPct(row.backtest.cagr) : '—'}
                        </td>
                        <td className="py-3 px-4 text-right font-mono-num text-xs whitespace-nowrap">
                          {row.redFlagCount > 0 ? (
                            <span className="text-[var(--hc-coral)] font-bold">
                              {row.redFlagCount} flag{row.redFlagCount === 1 ? '' : 's'}
                            </span>
                          ) : (
                            <span className="text-[var(--hc-muted)]">0</span>
                          )}
                        </td>
                        <td className="py-3 px-4 text-xs sm:text-sm text-[var(--hc-text)] max-w-md truncate">
                          {row.text}
                        </td>
                        <td className="py-3 px-4 text-right whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => setExpandedId(isOpen ? null : row.id)}
                            aria-expanded={isOpen}
                            className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--hc-violet)] hover:underline cursor-pointer"
                          >
                            {isOpen ? 'Hide' : 'Inspect'}
                            {isOpen ? (
                              <ChevronUp className="w-3.5 h-3.5" aria-hidden="true" />
                            ) : (
                              <ChevronDown className="w-3.5 h-3.5" aria-hidden="true" />
                            )}
                          </button>
                        </td>
                      </tr>

                      {isOpen && (
                        <tr className="bg-[var(--hc-surface-2)]/80">
                          <td colSpan={7} className="p-4 sm:p-5 space-y-3">
                            <p className="text-sm font-medium text-[var(--hc-text)]">
                              Full Claim: &ldquo;{row.text}&rdquo;
                            </p>

                            {row.backtest ? (
                              <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                                <div className="rounded-lg p-3 bg-[var(--hc-surface)] border border-[var(--hc-border)] space-y-1">
                                  <p className="font-semibold text-[var(--hc-mint)]">Parsed Rule</p>
                                  <p className="text-[var(--hc-text)]">{row.backtest.ruleDescription}</p>
                                </div>
                                <div className="rounded-lg p-3 bg-[var(--hc-surface)] border border-[var(--hc-border)] grid grid-cols-3 gap-2 font-mono-num">
                                  <div>
                                    <span className="block text-[var(--hc-muted)]">CAGR</span>
                                    <strong>{formatPct(row.backtest.cagr)}</strong>
                                  </div>
                                  <div>
                                    <span className="block text-[var(--hc-muted)]">Max DD</span>
                                    <strong className="text-[var(--hc-coral)]">
                                      {formatPct(row.backtest.maxDrawdown)}
                                    </strong>
                                  </div>
                                  <div>
                                    <span className="block text-[var(--hc-muted)]">5y Beat SPY</span>
                                    <strong>{(row.backtest.spyRollingWinRate * 100).toFixed(1)}%</strong>
                                  </div>
                                </div>
                              </div>
                            ) : (
                              <p className="text-xs text-[var(--hc-amber)]">
                                Untestable reason: {row.parsed.untestableReason}
                              </p>
                            )}

                            {row.redFlagDetails.length > 0 && (
                              <div className="space-y-1.5">
                                <p className="text-xs font-semibold text-[var(--hc-coral)]">
                                  Detected Red-Flag Phrases:
                                </p>
                                <ul className="space-y-1">
                                  {row.redFlagDetails.map((f) => (
                                    <li key={`${f.language ?? 'en'}-${f.id}`} className="text-xs text-[var(--hc-muted)]">
                                      <span className="font-mono-num uppercase text-[10px] px-1 py-0.5 rounded bg-[var(--hc-surface)] border border-[var(--hc-border)] mr-1.5">
                                        {f.language ?? 'en'}
                                      </span>
                                      <strong className="text-[var(--hc-text)]">&ldquo;{f.phrase}&rdquo;</strong> — {f.reason}
                                    </li>
                                  ))}
                                </ul>
                              </div>
                            )}

                            <p className="text-[11px] text-[var(--hc-muted)] pt-2 border-t border-[var(--hc-border)]">
                              Screening aid only. A human reviewer makes the final decision.
                            </p>
                          </td>
                        </tr>
                      )}
                    </React.Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
};
