import { describe, expect, it } from "vitest";
import { aggregateTradeFlows, type TradeFlowInput } from "./trade";

const flow = (
  year: number,
  type: "IMPORT" | "EXPORT",
  iso: string,
  valueInrPaise: number,
  capturedAt: string,
  sourceName = "source-a",
): TradeFlowInput => ({
  hsCode: "901839",
  year,
  tradeType: type,
  partnerCountryIso: iso,
  partnerCountryName: iso === "CN" ? "China" : iso === "US" ? "United States" : iso,
  valueInrPaise,
  sourceName,
  capturedAt,
});

describe("trade aggregation", () => {
  it("deduplicates partner-year flows across providers using the newest capture", () => {
    const flows: TradeFlowInput[] = [
      flow(2022, "IMPORT", "CN", 100, "2024-01-01T00:00:00Z"),
      flow(2022, "IMPORT", "US", 50, "2024-01-01T00:00:00Z"),
      flow(2023, "IMPORT", "CN", 110, "2024-01-01T00:00:00Z"),
      flow(2023, "IMPORT", "US", 60, "2024-01-01T00:00:00Z"),
      flow(2024, "IMPORT", "CN", 999, "2023-01-01T00:00:00Z", "old-source"),
      flow(2024, "IMPORT", "CN", 132, "2024-06-01T00:00:00Z", "new-source"),
      flow(2024, "IMPORT", "US", 60, "2024-01-01T00:00:00Z"),
      flow(2022, "EXPORT", "US", 30, "2024-01-01T00:00:00Z"),
      flow(2024, "EXPORT", "US", 48, "2024-01-01T00:00:00Z"),
    ];

    const aggregate = aggregateTradeFlows("901839", flows);
    expect(aggregate.hasData).toBe(true);
    expect(aggregate.years).toEqual([2022, 2023, 2024]);
    expect(aggregate.latestImportPaise).toBe(192); // 132 + 60, not 999
    expect(aggregate.latestExportPaise).toBe(48);
    expect(aggregate.flowCount).toBe(8);
    expect(aggregate.sources).toContain("new-source");
    expect(aggregate.sources).not.toContain("old-source");

    // 150 -> 192 over two periods = 13.14% CAGR
    expect(aggregate.importCagrBp).toBe(1_314);
    // 192 / (192 + 48) = 80%
    expect(aggregate.importDependencyBp).toBe(8_000);

    // 132/192 = 68.75%, 60/192 = 31.25%
    expect(aggregate.topSuppliers).toEqual([
      { iso: "CN", name: "China", valuePaise: 132, shareBp: 6_875 },
      { iso: "US", name: "United States", valuePaise: 60, shareBp: 3_125 },
    ]);
  });

  it("returns an explicit empty aggregate rather than fabricated totals", () => {
    const aggregate = aggregateTradeFlows("999999", []);
    expect(aggregate.hasData).toBe(false);
    expect(aggregate.latestImportPaise).toBe(0);
    expect(aggregate.years).toEqual([]);
    expect(aggregate.importCagrBp).toBeNull();
  });

  it("returns null CAGR when only one year is present", () => {
    const aggregate = aggregateTradeFlows("901839", [flow(2024, "IMPORT", "CN", 100, "2024-01-01")]);
    expect(aggregate.importCagrBp).toBeNull();
    expect(aggregate.importDependencyBp).toBe(10_000);
  });
});
