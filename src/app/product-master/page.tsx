import type { Metadata } from "next";
import { listProductsWithTradeCounts } from "@/lib/services/products";
import { listTradeHsCodes } from "@/lib/queries";
import { PageHeader, Badge } from "@/components/ui";
import { PackageSearch } from "lucide-react";
import { ProductMasterClient } from "./product-client";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "Product Master" };

export default async function ProductMasterPage() {
  const [products, tradeHsCodes] = await Promise.all([
    listProductsWithTradeCounts(),
    listTradeHsCodes(),
  ]);

  return (
    <>
      <PageHeader
        kicker="Master data · HS product catalog"
        title="Product Master"
        description="Define the products you actually intend to trade. HS-6 codes link the catalog to live trade flows, the Evaluator and evidence records. Margins are analyst assumptions, not market facts."
        actions={
          <>
            <Badge tone="accent">
              <PackageSearch size={10} /> {products.length} products
            </Badge>
            <Badge tone="muted">{tradeHsCodes.length} live HS codes</Badge>
          </>
        }
      />
      <ProductMasterClient
        initialProducts={products.map((product) => ({
          id: product.id,
          hsCode: product.hsCode,
          title: product.title,
          category: product.category,
          unit: product.unit,
          isImportDependent: product.isImportDependent,
          typicalMarginBp: product.typicalMarginBp,
          domesticConsumptionTrend: product.domesticConsumptionTrend,
          tradeFlows: product._count.tradeFlows,
          opportunities: product._count.opportunities,
        }))}
        liveHsCodes={tradeHsCodes}
      />
    </>
  );
}
