export { AdapterError, AdapterNotConfiguredError, AdapterFixtureDisabledError } from "@/lib/adapters/errors";

export type TenderPortalSource = "CPPP" | "GEM" | "STATE_PORTAL" | "CUSTOM_RSS" | "TEST_FIXTURE";

export interface NormalizedTender {
  tenderRefNumber: string;
  portalSource: string;
  issuingAuthority: string;
  title: string;
  description: string | null;
  category: string | null;
  state: string | null;
  estimatedValuePaise: number | null;
  emdPaise: number | null;
  submissionDeadline: Date | null;
  publishedAt: Date | null;
  sourceUri: string | null;
  rawPayload: string;
}

export interface TenderFeedResult {
  providerId: string;
  fetchedAt: string;
  feedShape: string;
  tenders: NormalizedTender[];
  rejected: Array<{ item: number; reason: string }>;
  warnings: string[];
  sourceUri: string;
}

export interface TenderFeedProvider {
  readonly id: string;
  readonly label: string;
  readonly requiredEnv: string[];
  isConfigured(): boolean;
  fetchActiveTenders(): Promise<TenderFeedResult>;
}
