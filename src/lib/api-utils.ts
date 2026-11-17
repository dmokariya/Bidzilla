import { NextResponse } from "next/server";
import { ZodError } from "zod";
import { ServiceError } from "@/lib/services/opportunities";
import { EngineInputError } from "@/lib/math/engine";
import { AdapterError, AdapterNotConfiguredError } from "@/lib/adapters/trade/types";

export function apiError(error: unknown): NextResponse {
  if (error instanceof AdapterNotConfiguredError) {
    return NextResponse.json(
      { error: error.message, code: "NOT_CONFIGURED", missingEnv: error.missingEnv },
      { status: 412 },
    );
  }
  if (error instanceof AdapterError) {
    return NextResponse.json({ error: error.message, code: "ADAPTER_ERROR" }, { status: 502 });
  }
  if (error instanceof ZodError) {
    return NextResponse.json(
      { error: "Validation failed", issues: error.issues.map((i) => ({ path: i.path.join("."), message: i.message })) },
      { status: 400 },
    );
  }
  if (error instanceof ServiceError) {
    return NextResponse.json({ error: error.message }, { status: error.status });
  }
  if (error instanceof EngineInputError || error instanceof TypeError) {
    return NextResponse.json({ error: error.message }, { status: 400 });
  }
  console.error("[api]", error);
  return NextResponse.json(
    { error: error instanceof Error ? error.message : "Unexpected server error" },
    { status: 500 },
  );
}
