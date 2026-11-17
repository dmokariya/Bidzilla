# BidZilla — Technical Validation & Implementation Plan

**Version:** 1.0 (local build) · **Date:** 17 November 2026
**Scope of this document:** what was validated, what is implemented, what is deliberately
deferred, and how each milestone is accepted.

---

## 1. Product thesis

BidZilla exists to answer: *where is money being spent, who is spending it, what do they
need, where is supply missing, how can I participate, and is the opportunity financially
worth pursuing?*

The unit of output is **not** a market report. It is a ranked, evidence-backed opportunity
record with a deterministic financial snapshot.

Success criteria for the first usable version:

1. A product category search returns real potential buyers (up to 50), with provenance and
   only the contact channels the source publishes.
2. Tenders can be ingested, validated, tracked by deadline/EMD, and converted into a deal.
3. HS-code trade data can be inspected for import dependence and CAGR.
4. Every opportunity has a reproducible landed-cost, margin, working-capital and score
   calculation, plus citations.
5. Persistence survives reloads; no fake data is presented as real.

---

## 2. Technical validation findings

| Question | Finding | Consequence |
|---|---|---|
| Can we get HS-6 bilateral trade data programmatically? | Yes — UN Comtrade v1. The keyless public preview returns real data (capped); a free key removes caps. Company-level importer names are not available. | Trade Intelligence is achievable live. Importer discovery still needs customs/paid data. |
| Can we get Indian 8-digit trade data? | Yes — DGCIS bulk CSV/XLS via tradestat.commerce.gov.in, no documented API. | Ship a validated CSV ingest and aggregate to HS-6. Manual download is a limitation. |
| Can we get CPPP tenders live? | The direct SPA API is encrypted/token-gated, but the independent Pipeworx gateway exposes a keyless live CPPP feed (~50 calls/day). | Use Pipeworx on demand with MEDIUM-confidence citations; keep XML/authorised-feed fallbacks. Do not bypass the official API. |
| Can we get real buyers? | Yes — OpenStreetMap/Overpass works keylessly (crowd-sourced, LOW confidence); Google Places/CSE are optional paid upgrades. None proves purchase intent. | Buyer Discovery is live without credentials; qualification remains essential. |
| Can we verify companies? | Not without an MCA/GST/KYC integration. | Show provenance and “status unknown”; link to manual checks. Do not fake verification. |
| Can an LLM do the financials? | No — unacceptable non-determinism. | Pure TypeScript integer engine; server recomputes. |
| Is one process enough? | Yes for a single analyst, SQLite, synchronous ingest. | Modular monolith; no microservices. |

Full source details and pricing: `docs/DATA_SOURCES.md`.

---

## 3. Architecture decisions

### ADR-1: Modular monolith (Next.js App Router + TypeScript)

One deployable process, server components for reads, route handlers for writes, client
components only where interaction is needed (evaluator, pipeline, ingest panels). Chosen for
maintainability, minimal operating cost and zero infrastructure. A queue/microservice split
is unjustified at current volume.

### ADR-2: SQLite by default, PostgreSQL supported

SQLite gives a zero-setup local workstation database. The Prisma schema is portable; switching
`provider` and `DATABASE_URL` moves to PostgreSQL. SQLite’s single-writer model is fine for a
local single-user tool; bulk ingest is chunked transactions.

### ADR-3: Integer paise + basis points

Floats are unacceptable for money. All storage and calculation uses integer paise and integer
basis points; `BigInt` intermediates prevent overflow; formatting is the only division.
`Prisma BigInt` values are converted at the server→client DTO boundary.

### ADR-4: Provider adapters with honest capability states

Interfaces (`TradeDataProvider`, `TenderFeedProvider`, `BuyerSearchProvider`) isolate
external dependencies. Missing keys produce explicit configuration errors and empty results.
Fixtures live in separate modules, require an explicit click, and are tagged at the database
level. No adapter falls back to fake data.

### ADR-5: Server-side recomputation

The evaluator recalculates locally for UX, but the API validates the raw assumptions, reruns
the engine, and ignores any client-supplied scores/financials. This prevents tampering and
keeps the audit trail reproducible.

### ADR-6: Evidence-first persistence

Opportunity creation writes calculation citations automatically. Tender/company/trade ingests
write source citations. Stage changes write audit records. The UI surfaces source, timestamp
and confidence. Data without a source cannot reach the pipeline (except analyst-supplied
evidence, which is marked `MANUAL`).

---

## 4. Milestones and acceptance criteria

### Milestone 0 — Foundation (complete)

- Next.js 14 + TS + Tailwind scaffolded; dev server fixed at `localhost:4444`.
- Prisma schema covers companies, products, tenders, trade flows, opportunities, evidence.
- `.env.example` documents SQLite/Postgres, all integrations, FX assumption.
- **Acceptance:** `npm run dev` serves the app; schema pushes; seed loads labelled fixtures.

### Milestone 1 — Deal Evaluator (complete)

- Pure engine with landed cost, margin, working capital and 8-factor scoring.
- Integer-only unit tests including a large sweep and deterministic reruns.
- Live UI with sliders/numeric inputs, score breakdown, evidence preview, persistence.
- **Acceptance:** `npm test` passes; changing inputs updates all outputs; saving writes a deal,
  financial snapshot and citations; reload shows the deal.

### Milestone 2 — Trade Intelligence (complete with data caveats)

- Comtrade v1 adapter (HS-6, partner breakdown, FX conversion, warnings) with a keyless
  public-preview mode and full authenticated mode.
- Live sync worker that replaces stale preview snapshots and discards duplicates/invalid rows.
- DGCIS CSV parser (RFC 4180, HS-8→HS-6, exact paise, line-level errors, dedupe).
- 3-year CAGR, import dependence ratio, top suppliers, bar chart, import-dependence flag.
- **Acceptance:** valid CSV persists and aggregates; invalid rows are rejected; missing data
  shows empty state and never synthetic values; provider without a key is clearly disabled.

### Milestone 3 — Tender Hunter (complete)

- RSS/Atom/structured XML parser; strict validation; IST deadlines; EMD/value extraction.
- **Live CPPP through Pipeworx**: one search + one detail call per notice; keyless ~50/day.
- **Gujarat/Vadodara live**: official VMC table + nProcure public closing reports; 30-day
  configurable window; Vadodara filter; bulk persistence.
- Feed fetch, saved-XML ingest, filters, countdown, EMD display, conversion to evaluator.
- **Acceptance:** 5 real CPPP notices persisted with EMD/deadlines; invalid feed items
  rejected with reasons; conversion links a tender to an opportunity and marks it converted.

### Milestone 4 — Buyer Discovery & Company Intelligence (complete)

- OpenStreetMap/Overpass live provider (keyless, LOW confidence, ODbL attribution).
- Manual company entry and buyer CSV import; notes, analyst verification and manual evidence.
- Optional Places New and CSE adapters; provider status; dedupe; max 50; save flow.
- Company dossier with provenance, unknown operational status, manual registry links,
  detected product overlap, linked opportunities and evidence cards.
- **Acceptance:** 10 real OSM companies saved with LOW-confidence evidence; duplicate save
  detected; manual notes/evidence persist; Google remains optional.

### Milestone 5 — Dashboard & Pipeline (complete)

- Kanban/list pipeline with all six stages, filters, PM stage changes with audit citation.
- Opportunity drawer: financial snapshot, score, company, tender, HS trade match, evidence.
- Dashboard: active opportunities, pipeline value, urgent tenders, high-margin imports,
  ranked best opportunities, adapter status, inventory.
- **Acceptance:** stage changes persist; drawer shows all linked data; dashboard totals match
  the database; all pages render without console errors.

### Milestone 6 — First commercial proof (in progress)

**Loaded:** 10 real unverified OSM companies, 6 products with linked live trade data, 3
analyst-scenario deals, 3,505 tenders (3,494 Gujarat/Vadodara + 11 central).

**Goal:** find up to 50 genuine potential buyers for one product category and qualify them.

1. Enable a Google Places key (billing) and/or CSE credentials.
2. Search a narrow category + geography (e.g. “diagnostic reagents distributor, Ahmedabad,
   Gujarat”).
3. Review each candidate against its website; disqualify irrelevant listings.
4. Save qualified companies; attach an evidence note with the page URL and date.
5. Evaluate the best prospects with real quotes and payment terms.
6. Contact and log outcomes as pipeline stage changes/evidence.

**Acceptance:** at least 10 qualified, source-linked buyers in the directory, and 3 with a
completed financial evaluation. If fewer exist, show fewer — never pad.

---

## 5. Deferred scope and why

| Feature | Reason deferred | Path to implementation |
|---|---|---|
| Live CPPP ingestion | Public feed retired; no API | Authorised provider feed or saved XML; licensed tender API contract |
| Tender document OCR/extraction | Needs downloads, OCR, human review | Add document store + extraction queue + review UI |
| Company registry (MCA/GST) | No free stable API; legal/contracting | Integrate licensed KYC API; store raw response as evidence |
| Importer-level trade data | Not publicly available | Purchase customs/trade-intelligence data; build an adapter |
| Supplier discovery | Secondary to buyer milestone | Add Alibaba/IndiaMART/authorised supplier APIs or manual sourcing module |
| AI research/summarisation | Determinism and verification priority | Optional adapter with citations + human review; never writes financial fields |
| Authentication/multi-user | Local single-user workstation | Add Auth.js/SSO, organisations, RBAC, CSRF, TLS |
| Background jobs/bulk processing | Current volume is small | Add a queue/worker (e.g. BullMQ) and progress UI |
| Notifications/alerts | Not needed for first proof | Scheduled job for deadlines/score changes |
| Export/backup | Not required for local pilot | CSV/PDF export, SQLite backup script |
| Automated E2E browser tests | Time; core paths manually verified | Playwright suite for save/convert/ingest flows |

---

## 6. Risks and mitigations

| Risk | Impact | Mitigation |
|---|---|---|
| External endpoints change/retire (CPPP already did) | Ingestion breaks | Configurable endpoints, explicit errors, saved-file fallback, no scraping dependency |
| Paid API misuse / surprise bills | Cost | Config-gated, request caps, no automatic background search, cost estimates documented |
| Buyer data mistaken for intent | Bad outreach/spend | Confidence labels, qualification checklist, no “verified” claims without a source |
| Macro trade data misread as a market gap | Wrong strategy | Explicit “trade ratio not supply gap” copy; require buyer/price evidence |
| Bad assumptions in evaluator | Wrong decision | Source evidence requirement, deterministic sensitivity via inputs, no LLM |
| FX assumption drift | Skewed INR values | Configurable rate, cited in evidence, recompute option |
| Duplicate trade/tender records | Double counting | Unique constraints + deterministic dedupe on aggregation |
| Fixture data leaking into decisions | False opportunities | `[TEST_FIXTURE]` tags at DB level, dashboard warning, reset instructions |
| SQLite corruption / loss | Data loss | Local backups; PostgreSQL for shared/production use |
| No auth if exposed | Unauthorised access | Bind to localhost only; document hardening before exposure |

---

## 7. Operating costs

| Scenario | Monthly external cost |
|---|---|
| Local use, manual tender XML + DGCIS CSV, no buyer search | **₹0 / USD 0** |
| Comtrade keyless preview | Free |
| OpenStreetMap buyer search | Free (fair use) |
| Comtrade authenticated | Free tier |
| Buyer discovery, 100 searches/month | ~USD 6–10 (Places, verify pricing) |
| Buyer discovery, 1,000 searches/month | ~USD 60–80 |
| Licensed tender feed | Quote-based |
| Paid company KYC | Quote-based |
| Hosting | None while local; VPS only if you expose it |

There is no recurring BidZilla subscription; all paid components are optional and
configuration-gated. No subscriptions were purchased or credentials created during this build.

---

## 8. Next actions (recommended order)

1. Run one real buyer-discovery campaign with 10–20 qualified prospects; measure usefulness.
2. Obtain one authorised tender feed (or standardise a saved-XML workflow) and ingest daily.
3. Add manual evidence capture UI for websites/calls (currently evidence is created on
   discovery/creation; analyst notes require API inserts or seed changes).
4. Decide whether to buy a licensed tender/company-data provider; review terms first.
5. Add authentication and backups before leaving localhost.
6. Only then add AI-assisted research/extraction, with mandatory citations and review.

---

## 9. Acceptance test log (this build)

- `npm run dev` → `http://localhost:4444` (HTTP 200 on all routes).
- `npm test` → 49/49 passing.
- Product master: 6 products created/updated via CSV, all linked to 2,947 live trade rows.
- Company intake: 10 OSM companies persisted; manual notes and manual evidence persisted.
- Pipeline: 3 scenario deals created with real company/product links, calculation evidence
  and LOW-confidence assumption citations.
- Tender Hunter: 11 live central CPPP notices via Pipeworx, with EMD/deadlines.
- Gujarat Desk: 3,494 official VMC + nProcure notices in a 30-day closing window; VMC
  titles/PDFs, nProcure limited metadata (no invented EMD/title).
- Lifecycle: PowerStation owns start/stop through `com.bidzilla.server`; no background
  worker; `/api/health` returns `200 ok` while the app is on.
- Live keyless Comtrade sync: 2,947 real rows across HS 901839/901890/300490/300215
  (2023–2025); two codes returned zero and stayed empty. Stale snapshots replaced.
- Live OSM buyer search returned 19 real Ahmedabad POIs; not auto-saved.
- CPPP encrypted API request rejected with HTTP 500; no tender data fabricated.
- `npx tsc --noEmit` → clean.
- `npm run build` → passing.
- UI deal save → persisted with 4 derived citations; reload shows the deal.
- API deal save → landed cost ₹54.56, margin 26.27%, WC ₹12,27,600 for the smoke-test
  assumptions; values recomputed identically.
- CSV ingest → 2 rows saved, 0 rejected; aggregate includes 2025 and recomputes CAGR.
- RSS ingest → valid row accepted with ₹1.25 Cr / ₹2.5 L / IST deadline; invalid row rejected.
- Buyer search without keys → configured=false, 0 candidates; fixture mode → 4 labelled rows.
- CPPP live fetch → HTTP 502 surfaced with the actual 404 message and guidance.
- Browser console → zero errors on dashboard, evaluator and pipeline drawer.

---

## 10. Definition of done for this phase

This build is **complete for the master specification phases 1–5 plus the operational P0/P1
work**. Live keyless trade, buyer, central CPPP and Gujarat/Vadodara tender data are working
through validated adapters; company intake, evidence capture, product master, PowerStation
lifecycle, manual backups and health checks are operational. Google, paid tender feeds and
registry/KYC providers remain optional upgrades. Scenario deal inputs are explicitly
labelled assumptions, not quotes.

The system is ready for the next phase only after a real buyer-discovery campaign and a real
tender feed are exercised with the operator's credentials.
