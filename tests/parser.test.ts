import { describe, expect, it } from 'vitest';
import { PriceDataset, PriceRow, runBacktest } from '../src/engine/index.ts';
import { verifyNarrationNumbers } from '../src/explain/numberGuard.ts';
import { parseClaimWithKeywords } from '../src/parser/keywordParser.ts';
import { detectRedFlags } from '../src/parser/redFlags.ts';
import { ParsedClaimSchema, sanitizeParsedClaim } from '../src/parser/schema.ts';

describe('Parser — Schema Validation & Keyword Parser', () => {
  it('parses trend, rebalance, and fixed_mix claims cleanly against schema', () => {
    const trend = parseClaimWithKeywords(
      'Hold SPY only when it is above its 200-day moving average, otherwise stay in cash.',
    );
    expect(ParsedClaimSchema.safeParse(trend.parsed).success).toBe(true);
    expect(trend.parsed.testable).toBe(true);
    expect(trend.parsed.ruleType).toBe('trend');
    expect(trend.parsed.assets).toEqual(['SPY']);
    expect(trend.parsed.params.smaWindow).toBe(200);

    const reb = parseClaimWithKeywords('Rebalance monthly to equal weights across SPY, AGG, and GLD.');
    expect(reb.parsed.testable).toBe(true);
    expect(reb.parsed.ruleType).toBe('rebalance');
    expect(reb.parsed.assets).toEqual(['SPY', 'AGG', 'GLD']);

    const mix = parseClaimWithKeywords('Invest 60% in SPY and 40% in AGG, rebalanced monthly.');
    expect(mix.parsed.testable).toBe(true);
    expect(mix.parsed.ruleType).toBe('fixed_mix');
    expect(mix.parsed.params.weights).toEqual({ SPY: 0.6, AGG: 0.4 });
  });

  it('rejects unsupported assets, crypto, stock tips, and invalid JSON schemas', () => {
    const btc = parseClaimWithKeywords('Buy Bitcoin whenever the 200-day moving average turns upward.');
    expect(btc.parsed.testable).toBe(false);
    expect(btc.parsed.ruleType).toBeNull();

    const nvda = parseClaimWithKeywords('Buy Nvidia stock today because AI demand will double your money.');
    expect(nvda.parsed.testable).toBe(false);

    expect(sanitizeParsedClaim({ bogus: true })).toBeNull();
  });
});

describe('Parser — Offline Red-Flag Detector', () => {
  it('flags hype phrases and returns quoted with no timeframe, without false positives on allocations', () => {
    const hype = detectRedFlags(
      'Act now! This secret 200-day moving average is 100% safe, guaranteed, risk-free, and made 35% returns!',
    );
    const ids = hype.map((h) => h.id);
    expect(ids).toContain('guaranteed');
    expect(ids).toContain('risk_free');
    expect(ids).toContain('safe_100');
    expect(ids).toContain('secret');
    expect(ids).toContain('urgency');
    expect(ids).toContain('return_without_timeframe');

    // Clean allocation claim should have zero red flags
    const clean = detectRedFlags('Invest 60% in SPY and 40% in AGG, rebalanced monthly.');
    expect(clean.length).toBe(0);
  });

  it('detects Spanish, French, German, and Hindi/Hinglish promotional red flags', () => {
    const es = detectRedFlags('Actúa ahora: rendimiento garantizado sin riesgo, duplica tu dinero!');
    expect(es.some((f) => f.language === 'es' && f.category === 'guarantee')).toBe(true);
    expect(es.some((f) => f.language === 'es' && f.category === 'double_money')).toBe(true);

    const fr = detectRedFlags('Agissez maintenant : méthode secrète garantie sans risque.');
    expect(fr.some((f) => f.language === 'fr' && f.category === 'risk_free')).toBe(true);

    const de = detectRedFlags('Jetzt handeln: Geheimtipp 100% sicher, Geld verdoppeln!');
    expect(de.some((f) => f.language === 'de' && f.category === 'double_money')).toBe(true);

    const hi = detectRedFlags('अभी निवेश करें: बिना जोखिम पक्का मुनाफा और पैसा दोगुना!');
    expect(hi.some((f) => f.language === 'hi' && f.category === 'guarantee')).toBe(true);
  });
});

describe('Explainer — Number Guard', () => {
  it('passes narration using only engine numbers and rejects fabricated numbers', () => {
    const rows: PriceRow[] = [];
    const start = new Date('2015-01-02T00:00:00Z');
    let spy = 100;
    let agg = 100;
    for (let i = 0; i < 400; i++) {
      const dt = new Date(start.getTime() + i * 86400_000);
      if (dt.getUTCDay() === 0 || dt.getUTCDay() === 6) continue;
      spy *= 1.0005;
      agg *= 1.0001;
      rows.push({
        date: dt.toISOString().slice(0, 10),
        prices: { SPY: spy, QQQ: spy, AGG: agg, GLD: 100, EFA: 100, VNQ: 100 },
      });
    }
    const ds: PriceDataset = {
      rows,
      startDate: rows[0].date,
      endDate: rows[rows.length - 1].date,
      isSynthetic: true,
    };
    const report = runBacktest(
      ds,
      { ruleType: 'fixed_mix', assets: ['SPY', 'AGG'], params: { weights: { SPY: 0.6, AGG: 0.4 } } },
      { startDate: rows[0].date, endDate: rows[rows.length - 1].date, costBps: 5 },
    );

    const validNarration = `Starting from $100 with 5 bps cost and 0% cash rate, the 60/40 rule ended at $${report.strategy.metrics.endingValue.toFixed(2)} with a CAGR of ${(report.strategy.metrics.cagr * 100).toFixed(1)}%.`;
    const passCheck = verifyNarrationNumbers(validNarration, report);
    expect(passCheck.passed).toBe(true);

    const hallucinatedNarration = `This strategy delivered a guaranteed 42.7% annual return and grew $100 to $987.65!`;
    const failCheck = verifyNarrationNumbers(hallucinatedNarration, report);
    expect(failCheck.passed).toBe(false);
    expect(failCheck.unauthorizedNumbers.length).toBeGreaterThan(0);
  });
});
