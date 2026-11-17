import { z } from "zod";
import type { NormalizedTender } from "./types";

/**
 * Schema validator for procurement notices. Required fields are the minimum
 * needed to deduplicate and act on a tender. Missing values stay null — the
 * adapter never guesses EMD or tender value.
 */
export const tenderSchema = z.object({
  tenderRefNumber: z.string().trim().min(2).max(250),
  portalSource: z.string().trim().min(2).max(120),
  issuingAuthority: z.string().trim().min(2).max(400),
  title: z.string().trim().min(3).max(1_000),
  description: z.string().max(20_000).nullable(),
  category: z.string().max(200).nullable(),
  state: z.string().max(120).nullable(),
  estimatedValuePaise: z.number().int().min(0).max(Number.MAX_SAFE_INTEGER).nullable(),
  emdPaise: z.number().int().min(0).max(Number.MAX_SAFE_INTEGER).nullable(),
  submissionDeadline: z.date().nullable(),
  publishedAt: z.date().nullable(),
  sourceUri: z.string().max(2_000).nullable(),
  rawPayload: z.string().max(50_000),
});

export type ValidatedTender = z.infer<typeof tenderSchema>;

export function validateTender(input: NormalizedTender): {
  ok: true;
  tender: ValidatedTender;
} | {
  ok: false;
  issues: string[];
} {
  const result = tenderSchema.safeParse(input);
  if (!result.success) {
    return {
      ok: false,
      issues: result.error.issues.map((issue) => `${issue.path.join(".")}: ${issue.message}`),
    };
  }
  return { ok: true, tender: result.data };
}
