import { CpppFeedProvider } from "./cppp";
import { PipeworxTenderProvider } from "./pipeworx";
import { getTenderFixtures } from "./fixtures";
import type { TenderFeedProvider } from "./types";

export * from "./types";
export * from "./cppp";
export * from "./pipeworx";
export * from "./gujarat";
export * from "./validator";
export { getTenderFixtures };

export function getTenderProviders(): TenderFeedProvider[] {
  return [new CpppFeedProvider()];
}
