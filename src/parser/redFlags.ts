/**
 * Offline, rule-based multilingual consumer-protection red-flag detector.
 * Supports English (en), Spanish (es), French (fr), German (de), and Hindi/Hinglish (hi),
 * or automatic all-language screening ("auto").
 */

import { RedFlagMatch } from './schema.ts';

export type RedFlagLanguage = 'auto' | 'en' | 'es' | 'fr' | 'de' | 'hi';

export const RED_FLAG_LANGUAGES: Array<{ code: RedFlagLanguage; label: string }> = [
  { code: 'auto', label: 'All Languages (Auto)' },
  { code: 'en', label: 'English (EN)' },
  { code: 'es', label: 'Español (ES)' },
  { code: 'fr', label: 'Français (FR)' },
  { code: 'de', label: 'Deutsch (DE)' },
  { code: 'hi', label: 'हिन्दी / Hinglish (HI)' },
];

interface FlagRule {
  id: string;
  language: 'en' | 'es' | 'fr' | 'de' | 'hi';
  category: RedFlagMatch['category'];
  pattern: RegExp;
  reason: string;
}

const PHRASE_RULES: FlagRule[] = [
  // --- ENGLISH ---
  {
    id: 'guaranteed',
    language: 'en',
    category: 'guarantee',
    pattern: /\b(guaranteed|guarantee|guarantees)\b/i,
    reason:
      'Market investments carry risk of loss. Legitimate strategies never guarantee future returns or protection.',
  },
  {
    id: 'risk_free',
    language: 'en',
    category: 'risk_free',
    pattern: /\b(risk[\s-]*free|zero[\s-]*risk|no[\s-]*risk|no[\s-]*downside)\b/i,
    reason:
      'No market strategy is truly risk-free. Even cash and bonds face inflation, rate, or timing risk.',
  },
  {
    id: 'cant_lose',
    language: 'en',
    category: 'cant_lose',
    pattern: /\b(can['’]?t\s+lose|cannot\s+lose|never\s+lose|impossible\s+to\s+lose)\b/i,
    reason:
      'Every investing rule can lose money during unfavorable market regimes or extended drawdowns.',
  },
  {
    id: 'safe_100',
    language: 'en',
    category: 'safe_claim',
    pattern: /\b(100%\s*safe|completely\s+safe|totally\s+safe)\b/i,
    reason:
      'Calling an investment "100% safe" hides real volatility and drawdown risks.',
  },
  {
    id: 'sure_thing',
    language: 'en',
    category: 'sure_thing',
    pattern: /\b(sure\s+thing|surefire|foolproof|fail[\s-]*proof)\b/i,
    reason:
      'Overconfident "sure thing" wording is a common marketing hook used to bypass critical due diligence.',
  },
  {
    id: 'double_money',
    language: 'en',
    category: 'double_money',
    pattern: /\b((?:will\s+)?(?:double|triple|quadruple|10x)\s+your\s+money|double\s+your\s+(?:savings|portfolio|investment))\b/i,
    reason:
      'Promising to rapidly multiply your money is a classic hype signal that ignores compounding math and risk.',
  },
  {
    id: 'secret',
    language: 'en',
    category: 'secret_insider',
    pattern: /\b(secret(?:\s+\w+)?|wall\s+street\s+doesn['’]?t\s+want\s+you\s+to\s+know)\b/i,
    reason:
      'Framing a public market tactic as a "secret" creates false exclusivity around ordinary rules.',
  },
  {
    id: 'insider',
    language: 'en',
    category: 'secret_insider',
    pattern: /\b(insider(?:\s+tip|\s+secret|\s+info)?)\b/i,
    reason:
      'Claiming "insider" edge is a major consumer-protection warning sign (and actual insider trading is illegal).',
  },
  {
    id: 'urgency',
    language: 'en',
    category: 'urgency',
    pattern:
      /\b(act\s+now|limited\s+time|before\s+it['’]?s\s+too\s+late|don['’]?t\s+miss\s+out|join\s+before\s+midnight|before\s+midnight|last\s+chance|hurry\s+up|before\s+this\s+.*disappears|today\s+only)\b/i,
    reason:
      'Artificial urgency pressures people to act before checking fees, risks, and independent evidence.',
  },

  // --- SPANISH (ES) ---
  {
    id: 'es_guaranteed',
    language: 'es',
    category: 'guarantee',
    pattern: /\b(garantizad[oa]s?|garantía\s+de\s+ganancia|rendimiento\s+garantizado)\b/i,
    reason: 'Spanish guarantee wording ("garantizado"): investments cannot guarantee future returns.',
  },
  {
    id: 'es_risk_free',
    language: 'es',
    category: 'risk_free',
    pattern: /\b(sin\s+riesgo|cero\s+riesgo|libre\s+de\s+riesgo|100%\s*segur[oa])\b/i,
    reason: 'Spanish risk-free claim ("sin riesgo" / "100% seguro"): hides real market drawdown risk.',
  },
  {
    id: 'es_cant_lose',
    language: 'es',
    category: 'cant_lose',
    pattern: /\b(no\s+puedes\s+perder|imposible\s+perder|nunca\s+pierdes)\b/i,
    reason: 'Spanish "cannot lose" claim ("no puedes perder"): every strategy faces losing regimes.',
  },
  {
    id: 'es_double_money',
    language: 'es',
    category: 'double_money',
    pattern: /\b(duplica\s+tu\s+dinero|duplicar\s+tu\s+dinero|triplica\s+tu\s+dinero)\b/i,
    reason: 'Spanish rapid-multiplication promise ("duplica tu dinero"): classic promotional hype.',
  },
  {
    id: 'es_secret_insider',
    language: 'es',
    category: 'secret_insider',
    pattern: /\b(método\s+secreto|secreto\s+financiero|información\s+privilegiada)\b/i,
    reason: 'Spanish secret/insider appeal ("método secreto" / "información privilegiada").',
  },
  {
    id: 'es_urgency',
    language: 'es',
    category: 'urgency',
    pattern: /\b(actúa\s+ahora|tiempo\s+limitado|última\s+oportunidad|no\s+te\s+lo\s+pierdas|solo\s+hoy)\b/i,
    reason: 'Spanish high-pressure urgency phrase ("actúa ahora" / "tiempo limitado").',
  },

  // --- FRENCH (FR) ---
  {
    id: 'fr_guaranteed',
    language: 'fr',
    category: 'guarantee',
    pattern: /\b(garanti[es]?|rendement\s+garanti|gains?\s+garantis?)\b/i,
    reason: 'French guarantee claim ("garanti"): financial markets never guarantee future returns.',
  },
  {
    id: 'fr_risk_free',
    language: 'fr',
    category: 'risk_free',
    pattern: /\b(sans\s+risque|zéro\s+risque|100%\s*s[uû]r)\b/i,
    reason: 'French risk-free wording ("sans risque" / "100% sûr"): conceals volatility and loss risk.',
  },
  {
    id: 'fr_cant_lose',
    language: 'fr',
    category: 'cant_lose',
    pattern: /\b(impossible\s+de\s+perdre|ne\s+pouvez\s+pas\s+perdre|valeur\s+s[uû]re)\b/i,
    reason: 'French overconfidence wording ("impossible de perdre").',
  },
  {
    id: 'fr_double_money',
    language: 'fr',
    category: 'double_money',
    pattern: /\b(double[rz]?\s+votre\s+argent|double[rz]?\s+votre\s+capital)\b/i,
    reason: 'French money-doubling claim ("doubler votre argent"): ignores risk and compounding math.',
  },
  {
    id: 'fr_secret_insider',
    language: 'fr',
    category: 'secret_insider',
    pattern: /\b(m[eé]thode\s+secr[eè]te|d[eé]lit\s+d['’]initi[eé]|tuyau\s+d['’]initi[eé])\b/i,
    reason: 'French secret/insider wording ("méthode secrète" / "initié").',
  },
  {
    id: 'fr_urgency',
    language: 'fr',
    category: 'urgency',
    pattern: /\b(agissez\s+maintenant|offre\s+limit[eé]e|derni[eè]re\s+chance|avant\s+minuit)\b/i,
    reason: 'French urgency pressure ("agissez maintenant" / "offre limitée").',
  },

  // --- GERMAN (DE) ---
  {
    id: 'de_guaranteed',
    language: 'de',
    category: 'guarantee',
    pattern: /\b(garantiert(?:e|er|es)?|garantierte\s+rendite)\b/i,
    reason: 'German guarantee claim ("garantiert"): market returns cannot be guaranteed.',
  },
  {
    id: 'de_risk_free',
    language: 'de',
    category: 'risk_free',
    pattern: /\b(risikofrei(?:e|er|es)?|kein\s+risiko|ohne\s+risiko|100%\s*sicher)\b/i,
    reason: 'German risk-free claim ("risikofrei" / "100% sicher"): hides drawdown risk.',
  },
  {
    id: 'de_double_money',
    language: 'de',
    category: 'double_money',
    pattern: /\b(geld\s+verdoppeln|kapital\s+verdoppeln|verdoppelt\s+ihr\s+geld)\b/i,
    reason: 'German money-doubling claim ("Geld verdoppeln"): classic promotional hype.',
  },
  {
    id: 'de_secret_insider',
    language: 'de',
    category: 'secret_insider',
    pattern: /\b(geheim(?:tipp|strategie|methode)|insider[\s-]*tipp)\b/i,
    reason: 'German secret/insider framing ("Geheimtipp" / "Insider-Tipp").',
  },
  {
    id: 'de_urgency',
    language: 'de',
    category: 'urgency',
    pattern: /\b(jetzt\s+handeln|nur\s+heute|begrenzte\s+zeit|letzte\s+chance|nicht\s+verpassen)\b/i,
    reason: 'German urgency pressure ("jetzt handeln" / "nur heute").',
  },

  // --- HINDI / HINGLISH (HI) ---
  {
    id: 'hi_guaranteed',
    language: 'hi',
    category: 'guarantee',
    pattern: /(गारंटी|पक्का\s+मुनाफा|निश्चित\s+रिटर्न|\bpakka\s+munafa\b|\bpakka\s+profit\b|\bguaranteed\s+munafa\b)/i,
    reason: 'Hindi/Hinglish guarantee claim ("गारंटी" / "pakka munafa"): returns cannot be guaranteed.',
  },
  {
    id: 'hi_risk_free',
    language: 'hi',
    category: 'risk_free',
    pattern: /(बिना\s+जोखिम|जीरो\s+रिस्क|100%\s*सुरक्षित|\bbina\s+risk\b|\bzero\s+risk\s+plan\b)/i,
    reason: 'Hindi/Hinglish risk-free wording ("बिना जोखिम" / "bina risk"): hides market loss risk.',
  },
  {
    id: 'hi_double_money',
    language: 'hi',
    category: 'double_money',
    pattern: /(पैसा\s+दोगुना|पैसे\s+डबल|\bpaisa\s+double\b|\bpaise\s+double\b)/i,
    reason: 'Hindi/Hinglish money-doubling claim ("पैसा दोगुना" / "paisa double").',
  },
  {
    id: 'hi_secret_insider',
    language: 'hi',
    category: 'secret_insider',
    pattern: /(सीक्रेट\s+तरीका|इनसाइडर\s+टिप|\bsecret\s+formula\b|\binsider\s+call\b)/i,
    reason: 'Hindi/Hinglish secret or insider tip framing.',
  },
  {
    id: 'hi_urgency',
    language: 'hi',
    category: 'urgency',
    pattern: /(अभी\s+निवेश\s+करें|सीमित\s+समय|आखिरी\s+मौका|\babhi\s+join\s+karein?\b|\blimited\s+offer\b)/i,
    reason: 'Hindi/Hinglish artificial urgency phrase ("अभी निवेश करें" / "abhi join karein").',
  },
];

const TIMEFRAME_PATTERN =
  /\b(per\s+year|a\s+year|annually|annualized|annualised|cagr|yr|year|years|decade|per\s+month|each\s+month|since\s+\d{4}|from\s+\d{4}|\d{4}\s*[-–to]+\s*\d{4}|over\s+\d+\s+(?:days|weeks|months|years)|in\s+20\d{2}|in\s+19\d{2}|next\s+year|by\s+(?:january|february|march|april|may|june|july|august|september|october|november|december)|al\s+a[ñn]o|por\s+a[ñn]o|par\s+an|pro\s+jahr|सालाना)\b/i;

const QUOTED_RETURN_PATTERN =
  /\b(?:(?:made|earned|delivered|delivers|gave|gives|pays|paying|returns?|gains?|profits?|yields?|surge[sd]?|up|grew|beats?\s+by|ganancias?\s+del?|rendement\s+de|rendite\s+von)\s+(\+?\d+(?:\.\d+)?%)|(\+?\d+(?:\.\d+)?%)\s+(?:returns?|gains?|profits?|yields?|upside|cagr|apy|apr|de\s+ganancia|de\s+rendement|rendite|रिटर्न|मुनाफा))\b/i;

export function hasStatedTimeframe(text: string): boolean {
  return TIMEFRAME_PATTERN.test(text);
}

export function extractQuotedReturnClaim(text: string): string | null {
  const m = text.match(QUOTED_RETURN_PATTERN);
  if (m) {
    return m[0].trim();
  }
  const dbl = text.match(/\b((?:will\s+)?(?:double|triple|10x)\s+your\s+money)\b/i);
  if (dbl) {
    return dbl[0].trim();
  }
  return null;
}

/**
 * Detect all consumer-protection red flags in a claim string across selected or all languages.
 */
export function detectRedFlags(
  text: string,
  language: RedFlagLanguage = 'auto',
): RedFlagMatch[] {
  const matches: RedFlagMatch[] = [];
  const seenCategories = new Set<string>();

  for (const rule of PHRASE_RULES) {
    if (language !== 'auto' && rule.language !== language) {
      continue;
    }
    const m = text.match(rule.pattern);
    if (m && !seenCategories.has(`${rule.language}:${rule.id}`)) {
      seenCategories.add(`${rule.language}:${rule.id}`);
      matches.push({
        id: rule.id,
        category: rule.category,
        phrase: m[0].trim(),
        reason: rule.reason,
        language: rule.language,
      });
    }
  }

  // Flag quoted percentage returns that omit a time period
  const retMatch = text.match(QUOTED_RETURN_PATTERN);
  if (retMatch && !hasStatedTimeframe(text)) {
    matches.push({
      id: 'return_without_timeframe',
      category: 'unframed_return',
      phrase: retMatch[0].trim(),
      reason:
        'A return number without a stated time period is meaningless—30% over 10 years is very different from 30% in one year.',
      language: language === 'auto' ? 'en' : language,
    });
  }

  return matches;
}

/**
 * Simple naive baseline used in evaluation ("guaranteed" keyword only).
 */
export function naiveRedFlagBaseline(text: string): boolean {
  return /\bguaranteed?\b/i.test(text);
}
