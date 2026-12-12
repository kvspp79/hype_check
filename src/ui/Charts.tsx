import React, { useMemo, useState } from 'react';
import { FullBacktestReport, formatPct } from '../engine/index.ts';

interface GrowthChartProps {
  report: FullBacktestReport;
  reduceMotion: boolean;
}

/**
 * Downsample an equity curve to ~160 points while preserving exact first and last points
 * so SVG rendering stays fast and crisp.
 */
function downsample<T>(arr: T[], maxPoints = 160): T[] {
  if (arr.length <= maxPoints) return arr;
  const out: T[] = [];
  const step = (arr.length - 1) / (maxPoints - 1);
  for (let i = 0; i < maxPoints; i++) {
    out.push(arr[Math.round(i * step)]);
  }
  return out;
}

/**
 * Colour-blind-safe palette + distinct dash patterns (solid, dashed, dotted, dash-dot).
 */
const SERIES_STYLE = {
  strategy: { color: 'var(--hc-mint)', dash: '', strokeWidth: 3, patternLabel: 'Solid line' },
  spy: { color: '#60A5FA', dash: '8 5', strokeWidth: 2.2, patternLabel: 'Dashed line' },
  equalWeight: { color: 'var(--hc-amber)', dash: '2 4', strokeWidth: 2.3, patternLabel: 'Dotted line' },
  sixtyForty: { color: 'var(--hc-violet)', dash: '10 4 2 4', strokeWidth: 2.2, patternLabel: 'Dash-dot line' },
};

export const GrowthChart: React.FC<GrowthChartProps> = ({ report, reduceMotion }) => {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  const sampled = useMemo(() => {
    const strat = downsample(report.strategy.equityCurve);
    const spy = downsample(report.baselines.spy.equityCurve);
    const eq = downsample(report.baselines.equalWeight.equityCurve);
    const sf = downsample(report.baselines.sixtyForty.equityCurve);
    const len = Math.min(strat.length, spy.length, eq.length, sf.length);

    let minVal = 100;
    let maxVal = 100;
    for (let i = 0; i < len; i++) {
      for (const v of [strat[i].value, spy[i].value, eq[i].value, sf[i].value]) {
        if (v < minVal) minVal = v;
        if (v > maxVal) maxVal = v;
      }
    }
    const pad = Math.max(10, (maxVal - minVal) * 0.08);
    return {
      len,
      strat: strat.slice(0, len),
      spy: spy.slice(0, len),
      eq: eq.slice(0, len),
      sf: sf.slice(0, len),
      minY: Math.max(0, minVal - pad),
      maxY: maxVal + pad,
    };
  }, [report]);

  const width = 760;
  const height = 300;
  const padL = 56;
  const padR = 20;
  const padT = 18;
  const padB = 34;
  const plotW = width - padL - padR;
  const plotH = height - padT - padB;

  const toX = (i: number) => padL + (i / Math.max(1, sampled.len - 1)) * plotW;
  const toY = (v: number) =>
    padT + plotH - ((v - sampled.minY) / Math.max(1, sampled.maxY - sampled.minY)) * plotH;

  const buildPath = (pts: Array<{ value: number }>) =>
    pts
      .map((p, i) => `${i === 0 ? 'M' : 'L'} ${toX(i).toFixed(1)} ${toY(p.value).toFixed(1)}`)
      .join(' ');

  const yTicks = [0, 0.25, 0.5, 0.75, 1].map((t) => sampled.minY + t * (sampled.maxY - sampled.minY));
  const xTickIndices = [0, Math.floor(sampled.len * 0.33), Math.floor(sampled.len * 0.66), sampled.len - 1];

  const activePoint = hoverIdx !== null ? hoverIdx : sampled.len - 1;

  const handleMouseMove = (e: React.MouseEvent<SVGSVGElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const relX = ((e.clientX - rect.left) / rect.width) * width;
    const ratio = Math.max(0, Math.min(1, (relX - padL) / plotW));
    setHoverIdx(Math.round(ratio * (sampled.len - 1)));
  };

  return (
    <figure className="space-y-3">
      {/* Accessible Legend */}
      <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-xs sm:text-sm">
        {[
          { key: 'strategy', label: report.strategy.label, end: report.strategy.metrics.endingValue, style: SERIES_STYLE.strategy },
          { key: 'spy', label: report.baselines.spy.label, end: report.baselines.spy.metrics.endingValue, style: SERIES_STYLE.spy },
          { key: 'equalWeight', label: report.baselines.equalWeight.label, end: report.baselines.equalWeight.metrics.endingValue, style: SERIES_STYLE.equalWeight },
          { key: 'sixtyForty', label: report.baselines.sixtyForty.label, end: report.baselines.sixtyForty.metrics.endingValue, style: SERIES_STYLE.sixtyForty },
        ].map((item) => (
          <div key={item.key} className="inline-flex items-center gap-2">
            <svg width="26" height="10" aria-hidden="true">
              <line
                x1="0"
                y1="5"
                x2="26"
                y2="5"
                stroke={item.style.color}
                strokeWidth={item.style.strokeWidth}
                strokeDasharray={item.style.dash || undefined}
              />
            </svg>
            <span className="font-medium text-[var(--hc-text)]">{item.label}</span>
            <span className="font-mono-num text-[var(--hc-muted)]">${item.end.toFixed(0)}</span>
          </div>
        ))}
      </div>

      {/* Interactive Readout Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-1.5 rounded-lg bg-[var(--hc-surface-2)] border border-[var(--hc-border)] text-xs font-mono-num">
        <span className="text-[var(--hc-muted)]">
          Date: <strong className="text-[var(--hc-text)]">{sampled.strat[activePoint]?.date}</strong>
        </span>
        <div className="flex flex-wrap gap-3">
          <span style={{ color: SERIES_STYLE.strategy.color }}>
            Rule: ${sampled.strat[activePoint]?.value.toFixed(2)}
          </span>
          <span style={{ color: SERIES_STYLE.spy.color }}>
            SPY: ${sampled.spy[activePoint]?.value.toFixed(2)}
          </span>
          <span style={{ color: SERIES_STYLE.equalWeight.color }}>
            EqWt: ${sampled.eq[activePoint]?.value.toFixed(2)}
          </span>
          <span style={{ color: SERIES_STYLE.sixtyForty.color }}>
            60/40: ${sampled.sf[activePoint]?.value.toFixed(2)}
          </span>
        </div>
      </div>

      <div className="w-full overflow-x-auto">
        <svg
          viewBox={`0 0 ${width} ${height}`}
          className="w-full h-auto min-w-[420px] select-none"
          role="img"
          aria-label={`Growth of $100 chart comparing ${report.strategy.label} against SPY buy-and-hold, equal-weight buy-and-hold, and 60/40 SPY/AGG from ${report.startDate} to ${report.endDate}.`}
          onMouseMove={handleMouseMove}
          onMouseLeave={() => setHoverIdx(null)}
        >
          {/* Horizontal grid + Y labels */}
          {yTicks.map((val, idx) => {
            const y = toY(val);
            return (
              <g key={idx}>
                <line
                  x1={padL}
                  y1={y}
                  x2={width - padR}
                  y2={y}
                  stroke="var(--hc-border)"
                  strokeDasharray="3 5"
                  strokeWidth="1"
                />
                <text
                  x={padL - 8}
                  y={y + 4}
                  textAnchor="end"
                  fill="var(--hc-muted)"
                  fontSize="11"
                  className="font-mono-num"
                >
                  ${Math.round(val)}
                </text>
              </g>
            );
          })}

          {/* X labels */}
          {xTickIndices.map((idx, k) => {
            const x = toX(idx);
            const label = sampled.strat[idx]?.date.slice(0, 7) ?? '';
            return (
              <text
                key={k}
                x={x}
                y={height - 10}
                textAnchor={k === 0 ? 'start' : k === xTickIndices.length - 1 ? 'end' : 'middle'}
                fill="var(--hc-muted)"
                fontSize="11"
                className="font-mono-num"
              >
                {label}
              </text>
            );
          })}

          {/* Baseline paths */}
          <path
            d={buildPath(sampled.sf)}
            fill="none"
            stroke={SERIES_STYLE.sixtyForty.color}
            strokeWidth={SERIES_STYLE.sixtyForty.strokeWidth}
            strokeDasharray={SERIES_STYLE.sixtyForty.dash}
          />
          <path
            d={buildPath(sampled.eq)}
            fill="none"
            stroke={SERIES_STYLE.equalWeight.color}
            strokeWidth={SERIES_STYLE.equalWeight.strokeWidth}
            strokeDasharray={SERIES_STYLE.equalWeight.dash}
          />
          <path
            d={buildPath(sampled.spy)}
            fill="none"
            stroke={SERIES_STYLE.spy.color}
            strokeWidth={SERIES_STYLE.spy.strokeWidth}
            strokeDasharray={SERIES_STYLE.spy.dash}
          />
          {/* Strategy primary path */}
          <path
            d={buildPath(sampled.strat)}
            fill="none"
            stroke={SERIES_STYLE.strategy.color}
            strokeWidth={SERIES_STYLE.strategy.strokeWidth}
            className={reduceMotion ? undefined : 'animate-draw-line'}
          />

          {/* Hover crosshair */}
          {hoverIdx !== null && (
            <g>
              <line
                x1={toX(hoverIdx)}
                y1={padT}
                x2={toX(hoverIdx)}
                y2={height - padB}
                stroke="var(--hc-text)"
                strokeOpacity="0.35"
                strokeDasharray="3 3"
              />
              <circle
                cx={toX(hoverIdx)}
                cy={toY(sampled.strat[hoverIdx].value)}
                r="4.5"
                fill={SERIES_STYLE.strategy.color}
                stroke="var(--hc-bg)"
                strokeWidth="2"
              />
            </g>
          )}
        </svg>
      </div>

      {/* Accessible text summary under chart */}
      <figcaption className="text-xs sm:text-sm text-[var(--hc-muted)] leading-relaxed">
        Chart summary: Starting from $100 on {report.startDate}, <strong>{report.strategy.label}</strong> (solid line) ended at{' '}
        <span className="font-mono-num text-[var(--hc-text)]">${report.strategy.metrics.endingValue.toFixed(2)}</span> by {report.endDate}, compared with{' '}
        <span className="font-mono-num text-[var(--hc-text)]">${report.baselines.spy.metrics.endingValue.toFixed(2)}</span> for SPY buy-and-hold (dashed),{' '}
        <span className="font-mono-num text-[var(--hc-text)]">${report.baselines.equalWeight.metrics.endingValue.toFixed(2)}</span> for {report.baselines.equalWeight.label} (dotted), and{' '}
        <span className="font-mono-num text-[var(--hc-text)]">${report.baselines.sixtyForty.metrics.endingValue.toFixed(2)}</span> for 60/40 SPY/AGG (dash-dot).
      </figcaption>
    </figure>
  );
};

interface StressChartProps {
  report: FullBacktestReport;
}

/**
 * Rolling 5-year start-date excess return chart (Rule Total Return minus SPY Buy & Hold Total Return).
 */
export const StressChart: React.FC<StressChartProps> = ({ report }) => {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  const windows = report.stressTest.windows;

  if (windows.length === 0) {
    return (
      <p className="text-sm text-[var(--hc-muted)]">
        Not enough trading history in this period to compute rolling 5-year windows.
      </p>
    );
  }

  const width = 760;
  const height = 230;
  const padL = 56;
  const padR = 16;
  const padT = 18;
  const padB = 34;
  const plotW = width - padL - padR;
  const plotH = height - padT - padB;

  const diffs = windows.map((w) => w.diffVsSpy);
  const maxAbs = Math.max(0.1, ...diffs.map((d) => Math.abs(d)));
  const minY = -maxAbs * 1.1;
  const maxY = maxAbs * 1.1;
  const toY = (v: number) => padT + plotH - ((v - minY) / (maxY - minY)) * plotH;
  const zeroY = toY(0);
  const barW = Math.max(3, plotW / windows.length - 1.5);

  const active = hoverIdx !== null ? windows[hoverIdx] : windows[windows.length - 1];

  return (
    <figure className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-1.5 rounded-lg bg-[var(--hc-surface-2)] border border-[var(--hc-border)] text-xs font-mono-num">
        <span className="text-[var(--hc-muted)]">
          Window: <strong className="text-[var(--hc-text)]">{active.startDate} → {active.endDate}</strong>
        </span>
        <div className="flex flex-wrap gap-3">
          <span>Rule: {formatPct(active.ruleReturn)}</span>
          <span>SPY: {formatPct(active.spyReturn)}</span>
          <span
            style={{
              color: active.diffVsSpy >= 0 ? 'var(--hc-mint)' : 'var(--hc-coral)',
            }}
          >
            Spread: {active.diffVsSpy >= 0 ? '+' : ''}{formatPct(active.diffVsSpy)}
          </span>
        </div>
      </div>

      <div className="w-full overflow-x-auto">
        <svg
          viewBox={`0 0 ${width} ${height}`}
          className="w-full h-auto min-w-[420px] select-none"
          role="img"
          aria-label={`Rolling 5-year start-date stress test showing total return difference between ${report.strategy.label} and SPY buy-and-hold across ${windows.length} monthly start dates.`}
        >
          {/* Y-axis ticks */}
          {[maxY * 0.85, 0, minY * 0.85].map((val, idx) => {
            const y = toY(val);
            return (
              <g key={idx}>
                <line
                  x1={padL}
                  y1={y}
                  x2={width - padR}
                  y2={y}
                  stroke={val === 0 ? 'var(--hc-text)' : 'var(--hc-border)'}
                  strokeOpacity={val === 0 ? 0.55 : 0.7}
                  strokeDasharray={val === 0 ? undefined : '3 5'}
                  strokeWidth={val === 0 ? 1.4 : 1}
                />
                <text
                  x={padL - 8}
                  y={y + 4}
                  textAnchor="end"
                  fill="var(--hc-muted)"
                  fontSize="11"
                  className="font-mono-num"
                >
                  {val > 0 ? '+' : ''}
                  {Math.round(val * 100)}%
                </text>
              </g>
            );
          })}

          {/* Bars */}
          {windows.map((w, i) => {
            const x = padL + (i / windows.length) * plotW;
            const yVal = toY(w.diffVsSpy);
            const barTop = Math.min(zeroY, yVal);
            const barH = Math.max(1.5, Math.abs(yVal - zeroY));
            const isWin = w.diffVsSpy > 0;
            const isHovered = hoverIdx === i;
            return (
              <rect
                key={w.startDate}
                x={x}
                y={barTop}
                width={barW}
                height={barH}
                rx="1.5"
                fill={isWin ? 'var(--hc-mint)' : 'var(--hc-coral)'}
                fillOpacity={isHovered ? 1 : 0.78}
                stroke={isHovered ? 'var(--hc-text)' : 'none'}
                strokeWidth="1.2"
                onMouseEnter={() => setHoverIdx(i)}
                onMouseLeave={() => setHoverIdx(null)}
              />
            );
          })}

          {/* X start/mid/end dates */}
          {[0, Math.floor(windows.length / 2), windows.length - 1].map((idx, k) => (
            <text
              key={k}
              x={padL + (idx / Math.max(1, windows.length - 1)) * plotW}
              y={height - 10}
              textAnchor={k === 0 ? 'start' : k === 2 ? 'end' : 'middle'}
              fill="var(--hc-muted)"
              fontSize="11"
              className="font-mono-num"
            >
              {windows[idx]?.startDate.slice(0, 7)}
            </text>
          ))}
        </svg>
      </div>

      <figcaption className="text-xs sm:text-sm text-[var(--hc-muted)] leading-relaxed">
        Stress-test summary: Across <strong>{report.stressTest.windowCount}</strong> rolling 5-year windows starting each month, this rule beat SPY buy-and-hold in{' '}
        <span className="font-mono-num text-[var(--hc-text)]">{(report.stressTest.vsSpy.winRate * 100).toFixed(1)}%</span> of windows (median 5-year total-return difference:{' '}
        <span className="font-mono-num text-[var(--hc-text)]">{formatPct(report.stressTest.vsSpy.medianDiff)}</span>), beat Equal-Weight in{' '}
        <span className="font-mono-num text-[var(--hc-text)]">{(report.stressTest.vsEqualWeight.winRate * 100).toFixed(1)}%</span>, and beat 60/40 in{' '}
        <span className="font-mono-num text-[var(--hc-text)]">{(report.stressTest.vsSixtyForty.winRate * 100).toFixed(1)}%</span>. Worst 5-year drawdown:{' '}
        <span className="font-mono-num text-[var(--hc-text)]">{formatPct(report.stressTest.worstWindowDrawdown)}</span>.
      </figcaption>
    </figure>
  );
};
