# BidZilla — Commercial intelligence for Indian procurement and import trade

> A local-first terminal that turns tenders, HS-code trade rows and company research into ranked opportunities, with every number traceable to its source.

**Status:** Active — local single-user build, data refreshed on demand.

## What it is

BidZilla is a Next.js application that runs on `localhost:4444` against SQLite. It ingests Indian public procurement notices (Gujarat VMC and nProcure, central CPPP through the Pipeworx gateway), UN Comtrade HS-6 trade flows, DGCIS 8-digit CSV exports and OpenStreetMap business listings, then turns them into a pipeline of opportunities scored by a deterministic financial engine. Every opportunity carries citations — source name, URI, raw snippet, capture time and confidence — and stores the raw assumptions behind its financial result, so the number can be re-derived later. It is a single-analyst tool: no login, no hosted service, no multi-tenant story.

The audience is me, deciding where to spend sourcing and bid effort in healthcare consumables and devices, but the model generalises to any HS-coded import category with public tender coverage.

## Why I built it

Market intelligence usually arrives as a PDF whose numbers cannot be checked. I wanted the opposite: open a deal, see landed cost, margin, working capital and score recomputed from raw assumptions in front of me, and click through to the tender row or trade row that justified each input. The underlying question was whether one analyst on one machine could get useful coverage of Indian procurement and import dependence without buying a data terminal.

The answer shaped the architecture as much as the features: if a source is unavailable, the adapter returns nothing and says why. A plausible-looking fake row is worse than an empty screen, because it silently corrupts every decision downstream.

## How it works

A modular monolith. Server components read through Prisma, route handlers write, client components exist only where interaction is needed (evaluator, pipeline, ingest panels). The engines and adapters import no framework code, so the same functions run in the browser for live recalculation and on the server as the authority before persistence.

```
app/ (9 screens + 18 route handlers)
  └── lib/services/*        Zod validation → engine → Prisma → serializers
        ├── lib/math/       deterministic finance and scoring (pure TS)
        ├── lib/adapters/   trade | tenders | search (replaceable interfaces)
        └── Prisma          SQLite (default) or PostgreSQL
```

- **`src/lib/math/engine.ts`** is the core. Landed cost is CIF + BCD + SWS + port handling + additional duty; margin is selling price minus landed cost in basis points; working capital is the cash-conversion cycle against monthly COGS. The opportunity score weights eight factors (demand, revenue, margin, competition, entry, capital, repeat, risk) that must total 10,000 bp, and bands the result as PRIORITY (≥80), STRONG (≥65), WATCH (≥50) or PASS.
- **Money is integer paise** (1 INR = 100 paise) and percentages are integer basis points. Intermediate products use `BigInt`; the only division is display formatting. `assertSafeInt` rejects anything else at the boundary.
- **`src/lib/services/opportunities.ts`** re-parses the raw assumptions, reruns `evaluateDeal` and writes the result. Client-supplied scores and financials are never trusted, so a tampered browser cannot change a stored score.
- **`prisma/schema.prisma`** holds six tables: companies, products, tenders, trade_flows, opportunities and evidence_records. Trade flows are unique on `(hs_code, year, trade_type, partner, source)` so a refresh replaces rather than duplicates.
- **Adapters** are grouped by family — `trade/comtrade.ts`, `trade/dgcis.ts`, `tenders/cppp.ts`, `tenders/pipeworx.ts`, `tenders/gujarat.ts`, `search/osm.ts`, `search/places.ts`, `search/cse.ts` — each reporting its own configuration state. Fixtures live in separate modules and are refused at the API unless `ALLOW_TEST_FIXTURES=true`.
- **Screens** map one-to-one onto the work: dashboard and ranking, deal evaluator, pipeline board with an evidence drawer, product master, trade intelligence, central tender hunter, Gujarat desk, buyer discovery and company dossiers.

## Engineering log

Everything below landed in one build commit (`691ff57`, 2026-11-17). I have split it by subsystem because that is how it was designed, not because it shipped in stages.

**2026-11-17 — The financial core**
- Integer-paise engine for landed cost, margin, working capital and the weighted score, with 24 unit tests in `engine.test.ts`.
- Evaluator screen that recalculates live while the API recomputes from raw assumptions before saving.
- Zod schemas and `EngineInputError` at every write boundary, so malformed money or basis points fail loudly.

**2026-11-17 — Evidence and the pipeline**
- Six-table Prisma schema with provenance, confidence level and confidence score on evidence rows.
- Automatic `DERIVED_CALCULATION` citations for landed cost, margin, working capital and score on every created opportunity, plus linked-company/product/tender citations.
- Kanban and list pipeline with an evidence drawer, raw-snippet expander and an audit citation on every stage change.

**2026-11-17 — Live sources, with their limits stated**
- Comtrade HS-6 adapter with a keyless capped preview; DGCIS 8-digit CSV ingest aggregated to HS-6.
- Pipeworx gateway for central CPPP notices, and a Gujarat desk that reads VMC's full table and nProcure's public closing reports over a configurable 1–60 day window.
- OpenStreetMap/Overpass buyer discovery with no key, optional Google Places/CSE, and manual entry/CSV import as the paths that always work.
- 49 tests across the engine, CSV/RSS parsers, tender adapters and trade analytics.

**2026-11-17 — Operating it**
- `docs/STATUS.md`, `docs/DATA_SOURCES.md`, `docs/GUJARAT_TENDERS.md`, `docs/POWERSTATION.md` and `docs/PLAN.md` record what works, what does not, and why each source decision was made.
- Health route, consistent SQLite backup script, manual live-sync worker, and lifecycle handed to a local switchboard rather than a loose `npm run dev`.

## Hard problems and how I solved them

- **Floating-point money in a system that ranks deals.** A one-paisa drift changes a band boundary and therefore the pipeline order. I moved every value to integer paise and basis points, kept intermediates in `BigInt`, rounded half-away-from-zero exactly once, and wrote a sweep test that walks hundreds of CIF/BCD combinations asserting the integer invariants hold.
- **Trusting the client for a number that gets persisted.** The evaluator recalculates in the browser for responsiveness, which invites tampering. The API ignores the posted evaluation entirely: it validates the assumptions, re-runs `evaluateDeal`, and stores only the server result, so the record is reproducible from its inputs.
- **nProcure serves an incomplete TLS chain that Node rejects while the OS trust store accepts.** Disabling TLS verification globally would have been the easy fix. Instead one adapter shells out to `curl` with a fixed URL, an argument array and no shell, so the date can never become an injection vector, and every other request keeps full verification.
- **The pressure to fabricate coverage.** nProcure's public closing report carries no title, EMD or value; OSM returns real businesses that may be hospitals rather than distributors. Rather than fill the gaps, those fields stay `null`, OSM results are marked LOW confidence and unverified, and the UI points at the official portal for confirmation. The system's usefulness comes from knowing which rows are weak.

## What I would do next

- Add a real company-verification path (MCA/GST) instead of manual links and "status unknown".
- Extract tender documents and run clause/EMD extraction with a human review queue, rather than linking PDFs.
- Replace the closing-date window with a durable tender archive so deadline history is queryable.
- Put authentication and TLS in front of the app before it ever leaves loopback.

## Stack

TypeScript, Next.js 14 (App Router), React 18, Prisma 5 with SQLite (PostgreSQL supported by switching the provider), Zod, Tailwind CSS, Vitest, fast-xml-parser, Node.js 20+.

## Running it

```bash
npm install
cp .env.example .env        # then fill only the sources you use
npx prisma db push          # create the schema; no demo data
npm run dev                 # http://localhost:4444
```

Day-to-day the app is started and stopped from a local PowerStation switchboard; the direct dev command is for setup only. Verification and data commands:

```bash
npm test            # 49 unit tests
npm run typecheck
npm run build
npm run live:sync   # one trade refresh, manual
npm run backup      # consistent SQLite snapshot
npm run health      # only while the app is running
```

Environment variables that matter: `DATABASE_URL`, `UN_COMTRADE_API_KEY` (optional), `UN_COMTRADE_PUBLIC_PREVIEW`, `TRADE_FX_USD_INR`, `PIPEWORX_ENABLED`, `PIPEWORX_API_KEY` (optional), `NOMINATIM_URL`, `OVERPASS_URL`, `GOOGLE_PLACES_API_KEY` / `GOOGLE_CSE_API_KEY` / `GOOGLE_CSE_ID` (optional paid), `LIVE_TRADE_HS_CODES`, `ALLOW_TEST_FIXTURES`. No credentials are committed.

> This is a local research tool with no authentication. Keep it on loopback.

Built with AI-assisted development under my direction.
