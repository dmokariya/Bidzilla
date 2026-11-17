/** Shared adapter error taxonomy (used by every external-data integration). */

export class AdapterNotConfiguredError extends Error {
  readonly providerId: string;
  readonly missingEnv: string[];
  constructor(providerId: string, label: string, missingEnv: string[]) {
    super(
      `${label} is not configured. Set ${missingEnv.join(", ")} in .env. BidZilla will not substitute fabricated data.`,
    );
    this.name = "AdapterNotConfiguredError";
    this.providerId = providerId;
    this.missingEnv = missingEnv;
  }
}

export class AdapterError extends Error {
  readonly providerId: string;
  constructor(providerId: string, message: string) {
    super(message);
    this.name = "AdapterError";
    this.providerId = providerId;
  }
}

export class AdapterFixtureDisabledError extends Error {
  constructor() {
    super("Test fixtures are disabled (ALLOW_TEST_FIXTURES=false).");
    this.name = "AdapterFixtureDisabledError";
  }
}
