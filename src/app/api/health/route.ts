import { NextResponse } from "next/server";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { prisma } from "@/lib/db";
import { adapterStatuses } from "@/lib/domain";

export const dynamic = "force-dynamic";

export async function GET() {
  const started = Date.now();
  let database: { ok: boolean; error?: string } = { ok: false };
  let counts = {
    tradeFlows: 0,
    companies: 0,
    products: 0,
    tenders: 0,
    opportunities: 0,
    evidence: 0,
  };
  let lastTradeCapturedAt: string | null = null;

  try {
    const [
      tradeFlows,
      companies,
      products,
      tenders,
      opportunities,
      evidence,
      latest,
    ] = await Promise.all([
      prisma.tradeFlow.count(),
      prisma.company.count(),
      prisma.product.count(),
      prisma.tender.count(),
      prisma.opportunity.count(),
      prisma.evidenceRecord.count(),
      prisma.tradeFlow.findFirst({ orderBy: { capturedAt: "desc" }, select: { capturedAt: true } }),
    ]);
    counts = { tradeFlows, companies, products, tenders, opportunities, evidence };
    lastTradeCapturedAt = latest?.capturedAt.toISOString() ?? null;
    database = { ok: true };
  } catch (error) {
    database = { ok: false, error: error instanceof Error ? error.message : "database error" };
  }

  let supervisor: {
    alive: boolean;
    heartbeatAt: string | null;
    ageSeconds: number | null;
    devPid: number | null;
    livePid: number | null;
    lastBackupAt: string | null;
  } = {
    alive: false,
    heartbeatAt: null,
    ageSeconds: null,
    devPid: null,
    livePid: null,
    lastBackupAt: null,
  };

  try {
    const file = join(process.cwd(), ".runtime", "supervisor.json");
    if (existsSync(file)) {
      const parsed = JSON.parse(readFileSync(file, "utf8")) as {
        heartbeatAt?: string;
        devPid?: number | null;
        livePid?: number | null;
        lastBackupAt?: string | null;
      };
      const age = parsed.heartbeatAt
        ? Math.max(0, Math.round((Date.now() - new Date(parsed.heartbeatAt).getTime()) / 1000))
        : null;
      supervisor = {
        alive: age !== null && age < 90,
        heartbeatAt: parsed.heartbeatAt ?? null,
        ageSeconds: age,
        devPid: parsed.devPid ?? null,
        livePid: parsed.livePid ?? null,
        lastBackupAt: parsed.lastBackupAt ?? null,
      };
    }
  } catch {
    // Leave supervisor unreachable.
  }

  const degraded =
    !database.ok || counts.tradeFlows === 0 || lastTradeCapturedAt === null;

  return NextResponse.json(
    {
      status: degraded ? "degraded" : "ok",
      checkedAt: new Date().toISOString(),
      responseMs: Date.now() - started,
      database,
      counts,
      lastTradeCapturedAt,
      managedBy: "PowerStation",
      lifecycle: {
        appId: "bidzilla",
        port: 4444,
        agent: "com.bidzilla.server",
        note: "Start/stop through PowerStation. Do not run a second dev server or background supervisor.",
      },
      supervisor,
      adapters: adapterStatuses().map((adapter) => ({
        id: adapter.id,
        state: adapter.state,
        configured: adapter.configured,
      })),
    },
    { status: degraded ? 503 : 200 },
  );
}
