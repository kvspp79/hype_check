import { jsPDF } from 'jspdf';
import { FullBacktestReport, formatPct } from '../engine/index.ts';
import { StructuredExplanation } from '../explain/template.ts';
import { RedFlagMatch } from '../parser/schema.ts';

/**
 * Generates a clean, downloadable one-page PDF summary of a Client Backtest Result.
 */
export function downloadResultPdf(
  claimText: string,
  report: FullBacktestReport,
  explanation: StructuredExplanation,
  redFlags: RedFlagMatch[],
): void {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'pt', format: 'letter' });
  const margin = 40;
  const pageWidth = doc.internal.pageSize.getWidth();
  const contentW = pageWidth - margin * 2;
  let y = 42;

  // Header
  doc.setFillColor(11, 15, 26);
  doc.rect(0, 0, pageWidth, 64, 'F');
  doc.setTextColor(242, 245, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(18);
  doc.text('HYPE CHECK — Backtest Audit Sheet', margin, 36);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(154, 166, 199);
  doc.text(
    `Period: ${report.startDate} to ${report.endDate} | Cost: ${report.costBps} bps | Cash: ${report.cashYieldMode === 'tbill' ? '3M T-Bill Proxy' : '0%'} | ${report.isSyntheticData ? 'SYNTHETIC DATA - NOT REAL' : 'Real CSV Data'}`,
    margin,
    52,
  );

  y = 84;
  doc.setTextColor(15, 23, 42);

  // Claim & Parsed Rule
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.text('Claim Tested:', margin, y);
  y += 14;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  const claimLines = doc.splitTextToSize(`"${claimText}"`, contentW);
  doc.text(claimLines, margin, y);
  y += claimLines.length * 12 + 6;

  doc.setFont('helvetica', 'bold');
  doc.text('Parsed Rule:', margin, y);
  y += 14;
  doc.setFont('helvetica', 'normal');
  const ruleLines = doc.splitTextToSize(report.ruleDescription, contentW);
  doc.text(ruleLines, margin, y);
  y += ruleLines.length * 12 + 10;

  // Verdict Banner
  const vColor: [number, number, number] =
    report.verdict.verdict === 'Held up'
      ? [4, 120, 87]
      : report.verdict.verdict === "Didn't hold up"
        ? [190, 18, 60]
        : [180, 83, 9];
  doc.setFillColor(vColor[0], vColor[1], vColor[2]);
  doc.roundedRect(margin, y, contentW, 38, 4, 4, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.text(`VERDICT: ${report.verdict.verdict.toUpperCase()}`, margin + 12, y + 17);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.8);
  const vReason = doc.splitTextToSize(report.verdict.summaryReason, contentW - 24);
  doc.text(vReason[0] ?? '', margin + 12, y + 31);
  y += 52;

  // Metrics Table
  doc.setTextColor(15, 23, 42);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.text('Performance Comparison (Net of Costs, $100 Start)', margin, y);
  y += 14;

  const cols = [margin, margin + 190, margin + 255, margin + 318, margin + 375, margin + 430, margin + 485];
  const headers = ['Strategy', 'Total Ret', 'CAGR', 'Ann. Vol', 'Sharpe', 'Max DD', 'Trades'];
  doc.setFillColor(237, 242, 251);
  doc.rect(margin, y - 10, contentW, 18, 'F');
  doc.setFontSize(8.5);
  headers.forEach((h, i) => doc.text(h, cols[i] + 2, y + 2));
  y += 18;

  const rows = [
    report.strategy,
    report.baselines.spy,
    report.baselines.equalWeight,
    report.baselines.sixtyForty,
  ];
  doc.setFont('helvetica', 'normal');
  for (const r of rows) {
    const m = r.metrics;
    const label = r.label.length > 30 ? `${r.label.slice(0, 29)}…` : r.label;
    doc.text(label, cols[0] + 2, y);
    doc.text(formatPct(m.totalReturn), cols[1] + 2, y);
    doc.text(formatPct(m.cagr), cols[2] + 2, y);
    doc.text(formatPct(m.annualizedVolatility), cols[3] + 2, y);
    doc.text(m.sharpeRatio.toFixed(2), cols[4] + 2, y);
    doc.text(formatPct(m.maxDrawdown), cols[5] + 2, y);
    doc.text(String(m.trades), cols[6] + 2, y);
    y += 16;
  }

  y += 8;
  // Rolling 5-year Stress Test
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.text(`Start-Date Stress Test (${report.stressTest.windowCount} Rolling 5-Year Monthly Windows)`, margin, y);
  y += 14;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.text(
    `Beat SPY: ${(report.stressTest.vsSpy.winRate * 100).toFixed(1)}% (median diff ${formatPct(report.stressTest.vsSpy.medianDiff)}) | Beat Equal-Weight: ${(report.stressTest.vsEqualWeight.winRate * 100).toFixed(1)}% | Beat 60/40: ${(report.stressTest.vsSixtyForty.winRate * 100).toFixed(1)}% | Worst 5y DD: ${formatPct(report.stressTest.worstWindowDrawdown)}`,
    margin,
    y,
    { maxWidth: contentW },
  );
  y += 28;

  // Explanation sections
  const sections: Array<[string, string]> = [
    ['What this means', explanation.whatThisMeans],
    ['What could go wrong', explanation.whatCouldGoWrong],
    ['What to verify yourself', explanation.whatToVerify],
  ];

  for (const [title, body] of sections) {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10);
    doc.text(title, margin, y);
    y += 13;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.8);
    const lines = doc.splitTextToSize(body, contentW);
    doc.text(lines.slice(0, 5), margin, y);
    y += Math.min(lines.length, 5) * 11 + 8;
  }

  // Red flags if any
  if (redFlags.length > 0 && y < 690) {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10);
    doc.setTextColor(190, 18, 60);
    doc.text(`Red Flags Detected (${redFlags.length}):`, margin, y);
    y += 13;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(15, 23, 42);
    const flagSummary = redFlags.map((f) => `"${f.phrase}" — ${f.reason}`).join(' | ');
    const flagLines = doc.splitTextToSize(flagSummary, contentW);
    doc.text(flagLines.slice(0, 3), margin, y);
  }

  doc.setDrawColor(200, 211, 232);
  doc.line(margin, 742, pageWidth - margin, 742);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.setTextColor(71, 85, 105);
  doc.text('Hype Check — Historical Backtest Summary', margin, 760);

  doc.save(`hype-check-report-${report.rule.ruleType}-${report.periodId}.pdf`);
}
