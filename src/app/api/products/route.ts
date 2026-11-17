import { NextResponse } from "next/server";
import { apiError } from "@/lib/api-utils";
import { listProductsWithTradeCounts, productInputSchema, saveProduct } from "@/lib/services/products";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const products = await listProductsWithTradeCounts();
    return NextResponse.json({ products });
  } catch (error) {
    return apiError(error);
  }
}

export async function POST(request: Request) {
  try {
    const input = productInputSchema.parse(await request.json());
    const product = await saveProduct(input, {
      type: "MANUAL",
      name: "Analyst product master",
      uri: "internal://products/manual",
      confidence: 75,
    });
    return NextResponse.json({ product }, { status: product.created ? 201 : 200 });
  } catch (error) {
    return apiError(error);
  }
}
