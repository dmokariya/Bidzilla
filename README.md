# BidZilla — Tender, trade and buyer data priced into one bid decision

> A local terminal that turns public tenders, HS-code trade flows and company research into ranked opportunities, each figure traceable to its source.

**Status:** Active — single-analyst local build, nothing hosted, no users beyond me.

## The problem

A distributor deciding what to bid on, or what to import next, works from three disconnected places: a tender portal, a customs trade table, and a spreadsheet that computes margin. The portal is free and hostile to search. The trade data is public and arrives as HS codes that do not line up with the products actually sold. The spreadsheet is where the decision happens, and it is rebuilt per deal, so the assumptions behind last quarter's margin are gone.

The commercial alternative is a subscription: a tender aggregator, a trade-intelligence terminal, a per-seat data product. Those give you a number and rarely the row behind it. On a container of healthcare consumables, a landed-cost error is large enough that "probably right" is not an input, and a bid prepared on a stale EMD figure wastes the preparation behind it.

The question was whether one analyst on one laptop could get useful coverage of Indian procurement and import dependence without buying the terminal, and keep every figure answerable to a source.

## What it is

A Next.js application on `localhost:4444` over SQLite. It ingests Gujarat VMC and nProcure notices, central CPPP through the Pipeworx gateway, UN Comtrade HS-6 flows, DGCIS 8-digit CSV exports and OpenStreetMap business listings, then scores opportunities with a deterministic financial engine. Every opportunity carries citations — source name, URI, raw snippet, capture time, confidence — and stores the assumptions behind its result, so a figure can be re-derived rather than trusted.

The commercial thesis is narrow: a tender says what a public buyer needs, an HS code says what the country already imports, and a buyer list says who could resell it. Put those on one screen and the question has an evidence trail rather than a hunch.

The working database holds **3,505** live tender rows (3,494 Gujarat and Vadodara, 11 central) and **2,947** Comtrade trade rows across four HS codes, with **0** fixture records. Six products, ten OSM-discovered companies, three scenario deals. It was built for sourcing work in healthcare consumables and devices and generalises to any HS-coded import category with public tender coverage. It is a single-analyst tool: no login, no hosted service, no multi-tenant story, and no revenue.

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
- **`prisma/schema.prisma`** holds six tables: companies, products, tenders, trade_flows, opportunities and evidence_records. Trade flows are unique on `(hs_code, year, trade_type, partner, source)`, so a refresh replaces rather than duplicates.
- **Adapters** are grouped by family — `trade/comtrade.ts`, `trade/dgcis.ts`, `tenders/cppp.ts`, `tenders/pipeworx.ts`, `tenders/gujarat.ts`, `search/osm.ts`, `search/places.ts`, `search/cse.ts` — each reporting its own configuration state. Fixtures live in separate modules and are refused at the API unless `ALLOW_TEST_FIXTURES=true`.
- **Screens** map one-to-one onto the work: dashboard and ranking, deal evaluator, pipeline board with an evidence drawer, product master, trade intelligence, central tender hunter, Gujarat desk, buyer discovery and company dossiers.

## Engineering log

**2026-11-17 — Build and acceptance test** (`691ff57`)
- The whole system landed in one commit. Everything below shipped together and was split by subsystem afterwards, not released in stages.
- Financial core: an integer-paise engine for landed cost, margin, working capital and the weighted score, with 24 unit tests, a Zod boundary at every write, and a server-side recomputation that ignores client-supplied numbers.
- Evidence and pipeline: a six-table schema with provenance and confidence on every row; automatic `DERIVED_CALCULATION` citations for cost, margin, working capital and score; a Kanban and list pipeline whose stage changes write an audit citation.
- Live sources: Comtrade HS-6 with a keyless capped preview, DGCIS CSV ingest aggregated to HS-6, Pipeworx for central CPPP, and a Gujarat desk reading VMC tables and nProcure closing reports over a configurable 1–60 day window; 49 tests in total.
- Operating record: `docs/STATUS.md`, `docs/DATA_SOURCES.md` and `docs/PLAN.md` log what works, what does not, source pricing, and the acceptance run — including two HS codes that returned zero rows and stayed empty.

## Hard problems and how I solved them

- **Floating-point money in a system that ranks deals.** A one-paisa drift changes a band boundary and therefore the pipeline order. Every value moved to integer paise and basis points, intermediates stay in `BigInt`, rounding happens half-away-from-zero exactly once, and a sweep test walks hundreds of CIF/BCD combinations asserting the invariants.
- **Trusting the client for a number that gets persisted.** The evaluator recalculates in the browser for responsiveness, which invites tampering. The API ignores the posted evaluation: it validates the assumptions, re-runs `evaluateDeal`, and stores only the server result, so the record is reproducible from its inputs.
- **nProcure serves an incomplete TLS chain that Node rejects while the OS trust store accepts.** Disabling TLS verification globally would have been the easy fix. Instead one adapter shells out to `curl` with a fixed URL, an argument array and no shell, so a date can never become an injection vector, and every other request keeps full verification.
- **The pressure to fabricate coverage.** nProcure's public closing report carries no title, EMD or value; OSM returns real businesses that may be hospitals rather than distributors. Those fields stay `null`, OSM results are marked LOW confidence and unverified, and the UI points at the official portal. The system is useful because it says which rows are weak.

## What it cost and what it returned

- **Money:** ₹0 per month for local use with manual tender XML, DGCIS CSV and keyless Comtrade. Optional buyer discovery is priced at roughly USD 6–10 per month for 100 Google Places searches. No subscription, paid credential or data contract was purchased.
- **Time:** one recorded build day, 2026-11-17, from the first commit to the acceptance log in `docs/PLAN.md`.
- **Revenue:** none. The app was not offered for sale, and no outside user has run it.
- **What it returns:** 3,505 tenders and 2,947 trade rows addressable from one screen, a landed cost and margin recomputed from stored assumptions, and an evidence model that leaves weak rows weak instead of filling the gaps.
- **Decision quality:** a deal that took an afternoon of spreadsheet work is priced in minutes, and the assumptions are stored, so the next one starts from a record rather than a blank sheet.
- **Unknown:** whether any of it changes a bid outcome. The recommended next step in `docs/PLAN.md` is a buyer campaign against 10–20 qualified prospects. That has not been run, so the commercial return is still a hypothesis.

## What I would do differently

- Run that buyer campaign before writing another adapter. The supply side of the system is better covered than the demand side is proven.
- Build the evidence capture UI for calls and site visits first. The model is only as good as the notes that go in, and today those notes need API inserts.
- Pick one vertical and one HS chapter and go deep, instead of building the general case for every HS-coded category.
- Put authentication and TLS in before a second user exists, not after the first one asks.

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
