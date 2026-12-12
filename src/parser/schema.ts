/**
 * Shared Zod schema and TypeScript types for parsed investing claims and red flags.
 */

import { z } from 'zod';
import { SUPPORTED_ASSETS } from '../engine/data.ts';

export const RuleTypeSchema = z.enum(['trend', 'rebalance', 'fixed_mix']);
export const ConfidenceSchema = z.enum(['low', 'medium', 'high']);

export const ParsedClaimSchema = z.object({
  testable: z.boolean(),
  ruleType: RuleTypeSchema.nullable(),
  assets: z.array(z.string()),
  params: z.record(z.string(), z.unknown()),
  quotedReturnClaim: z.string().nullable(),
  timeframeStated: z.boolean(),
  redFlags: z.array(z.string()),
  untestableReason: z.string().nullable(),
  confidence: ConfidenceSchema,
});

export type ParsedClaim = z.infer<typeof ParsedClaimSchema>;

export interface RedFlagMatch {
  id: string;
  category:
    | 'guarantee'
    | 'risk_free'
    | 'cant_lose'
    | 'safe_claim'
    | 'sure_thing'
    | 'double_money'
    | 'unframed_return'
    | 'secret_insider'
    | 'urgency';
  phrase: string;
  reason: string;
  language?: 'en' | 'es' | 'fr' | 'de' | 'hi';
}

export interface ClaimParseResponse {
  parsed: ParsedClaim;
  redFlagDetails: RedFlagMatch[];
  parserUsed: 'gemini' | 'keyword';
  fallbackTriggered: boolean;
}

export function sanitizeParsedClaim(raw: unknown): ParsedClaim | null {
  const result = ParsedClaimSchema.safeParse(raw);
  if (!result.success) {
    return null;
  }
  const data = result.data;
  const supported = new Set<string>(SUPPORTED_ASSETS);
  const cleanedAssets = Array.from(
    new Set(
      data.assets
        .map((a) => a.trim().toUpperCase())
        .filter((a) => supported.has(a)),
    ),
  );

  // If marked testable, require a valid ruleType
  if (data.testable && !data.ruleType) {
    return {
      ...data,
      testable: false,
      ruleType: null,
      assets: cleanedAssets,
      untestableReason:
        data.untestableReason ??
        'This claim could not be mapped cleanly to our supported rules (trend, monthly rebalance, or fixed mix).',
    };
  }

  return {
    ...data,
    assets: cleanedAssets,
  };
}
