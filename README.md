# BidZilla — Local Commercial Intelligence & Opportunity Engine

BidZilla is a local-first B2B opportunity engine for Indian procurement, HS-code trade
intelligence, buyer discovery and deterministic deal evaluation. It runs as a single
Next.js application on **http://localhost:4444** with SQLite by default.

The priority is not a pretty dashboard. The priority is a system that repeatedly surfaces
**evidence-backed commercial opportunities** and helps you decide where to spend time and
capital — while refusing to invent buyers, tenders, prices or trade values.

![stack](https://img.shields.io/badge/Next.js-14-000) ![db](https://img.shields.io/badge/Prisma-SQLite%2FPostgres-000) ![tests](https://img.shields.io/badge/tests-49%20passing-000)

---

## 1. Quick start

Prerequisites: Node.js 20+ (verified on Node 22), npm.

```bash
cd Bidzilla
cp .env.example .env          # optional if .env already exists
npm install
npx prisma db push            # creates the schema, no demo data
npm run dev                   # development only; normal use is via PowerStation
```

For daily use, do **not** run `npm run dev` directly: start BidZilla from PowerStation
(`http://127.0.0.1:1111`). The direct command is only for initial setup/development and must
not run alongside the PowerStation-managed instance.

### Live-data state (current)

The demo/fixture rows are **removed** and `ALLOW_TEST_FIXTURES=false`. Current live working
data:

- **2,947** real Comtrade trade rows (HS 901839, 901890, 300490, 300215; 2023–2025)
- **6** products in the master catalog, linked to trade flows
- **10** real OpenStreetMap-discovered healthcare companies
- **3,505** tenders: 3,494 Gujarat/Vadodara (VMC + nProcure) + 11 central via Pipeworx
- **3** evidence-backed scenario deals in the pipeline

**Lifecycle is owned by PowerStation** (`/Users/dinesh/Documents/GitHub/PowerStation`,
app id `bidzilla`, port 4444, LaunchAgent `com.bidzilla.server`). Start/stop BidZilla from
PowerStation's switchboard at <http://127.0.0.1:1111>. Do **not** run `npm run dev` or any
extra background worker while PowerStation manages it.

```bash
npm run live:sync             # one live trade refresh (manual, when app is on)
npm run health                # http://localhost:4444/api/health
npm run backup                # manual SQLite .backup into .runtime/backups
```

Buyer discovery is live through **OpenStreetMap/Overpass** (keyless, on-demand), with manual
company entry and buyer CSV import. Google Places/CSE remain optional paid upgrades. Tenders
are live through **Pipeworx India Tenders** for central CPPP and through the official
**Gujarat nProcure + VMC** public reports for Gujarat/Vadodara. The direct CPPP SPA API is
encrypted and is not bypassed; saved XML still works.

### Lifecycle

BidZilla is started and stopped by **PowerStation** only. See
`docs/POWERSTATION.md`. Do not use `nohup`, `screen`, or a second dev server alongside it.
The app is currently **stopped**; switch it on from PowerStation when needed. If you need a
data refresher, start the app, run `npm run live:sync`, then stop it again.

Stop the worker with `pkill -f "live-sync.ts"`. `.runtime/` is gitignored.

To load demo fixtures instead (destructive), run `npm run db:seed`. They are tagged
`[TEST_FIXTURE]` at company, tender, trade and evidence level, and fixture UI buttons stay
disabled while `ALLOW_TEST_FIXTURES=false`.

Other commands:

```bash
npm test                      # 49 unit tests (engine, CSV/RSS parsers, analytics)
npm run typecheck             # tsc --noEmit
npm run build                 # production build
npm start                     # production server on :4444
npm run db:seed               # destructive: clears and reloads fixtures
npm run db:studio             # Prisma Studio (separate port)
```

> **Port:** the requirement is hard-coded in the npm scripts (`next dev -p 4444`,
> `next start -p 4444`). If 4444 is occupied, stop the other process — do not silently
> change the port.

---

## 2. What is actually implemented

| Area | Status | Route / files |
|---|---|---|
| Deterministic financial engine + 24 tests | **Working** | `src/lib/math/engine.ts` |
| Deal Evaluator with live recalculation and persistence | **Working** | `/evaluator` |
| Opportunity pipeline (Kanban + list + drawer) | **Working** | `/pipeline` |
| Executive dashboard, ranked opportunities | **Working** | `/` |
| UN Comtrade v1 adapter (HS-6) | **Live — keyless preview; key adds full coverage** | `src/lib/adapters/trade/comtrade.ts` |
| Live trade refresh worker (replace/discard stale snapshots) | **Working** | `scripts/live-sync.ts` |
| Product master CRUD + CSV import | **Working** | `/product-master` |
| Manual company, buyer CSV import, notes & evidence | **Working** | `/buyer-discovery`, dossier |
| Live CPPP tenders via Pipeworx (keyless) | **Working, capped** | `/tender-hunter`, `adapters/tenders/pipeworx.ts` |
| Gujarat & Vadodara live tenders (VMC + nProcure) | **Working, 30-day window** | `/gujarat-tenders`, `adapters/tenders/gujarat.ts` |
| PowerStation lifecycle / health endpoint | **Managed by PowerStation** | PowerStation `apps.json`, `/api/health` |
| DGCIS 8-digit CSV ingest → HS-6 | **Working** | `src/lib/adapters/trade/dgcis.ts` |
| Trade intelligence, CAGR, top suppliers | **Working** | `/trade-intelligence` |
| CPPP / RSS / XML tender parser + validator | **Working** | `src/lib/adapters/tenders/cppp.ts` |
| CPPP direct live fetch | **Blocked** — SPA API encrypted; Pipeworx gateway used instead | `/tender-hunter` |
| Buyer discovery via OpenStreetMap/Overpass | **Live, keyless, LOW confidence** | `src/lib/adapters/search/osm.ts` |
| Buyer discovery via Google Places (New) | **Working, needs paid key** | `src/lib/adapters/search/places.ts` |
| Buyer discovery via Google Custom Search | **Working, needs key** | `src/lib/adapters/search/cse.ts` |
| Company dossier with evidence cards | **Working** | `/company-intelligence` |
| Evidence records + review drawer | **Working** | `evidence_records`, pipeline drawer |
| Company registry / MCA / GST lookup | **Not implemented** (no API) | manual links shown |
| Authentication | **Not implemented** (local single-user app) | see §9 |
| Background jobs / queues | **Not implemented** (synchronous ingest) | see §9 |

Full source assessment, pricing and limitations: **[docs/DATA_SOURCES.md](docs/DATA_SOURCES.md)**.
Provider/GitHub/MCP research: **[docs/SOURCES_RESEARCH.md](docs/SOURCES_RESEARCH.md)**.
Gujarat/Vadodara coverage: **[docs/GUJARAT_TENDERS.md](docs/GUJARAT_TENDERS.md)**.
Lifecycle: **[docs/POWERSTATION.md](docs/POWERSTATION.md)**.
Current status and pending items: **[docs/STATUS.md](docs/STATUS.md)**.
Architecture decisions, milestones and deferred scope: **[docs/PLAN.md](docs/PLAN.md)**.

---

## 3. Architecture

Single-process modular monolith:

```
Next.js 14 App Router (React Server Components + client workbench)
  ├── server queries / services / route handlers
  ├── pure TypeScript engines and adapters (no framework imports)
  └── Prisma → SQLite (default) | PostgreSQL (supported switch)
```

- **No microservices, no queue, no external AI dependency.** Local workstation execution.
- **Deterministic financial core.** Landed cost, margin, working capital and scoring are pure
  functions. The browser recalculates live; the server **recomputes from raw assumptions**
  before persisting, so a tampered client cannot change stored scores.
- **Money is integer paise** (1 INR = 100 paise). Percentages are integer basis points
  (1% = 100 bp). Intermediate products use `BigInt`; only display formatting divides.
- **Adapters are replaceable interfaces** with explicit configuration status. Unconfigured
  adapters return zero results and a configuration message — never synthetic substitutes.
- **Fixtures are isolated** in `fixtures.ts` modules, require an explicit user action, and
  are tagged `[TEST_FIXTURE]` with LOW confidence.

### Data model

`prisma/schema.prisma` contains:

- `companies` — legal name, trade name, CIN, GSTIN, city, state, website, phone, buyer/supplier flags, provenance.
- `products` — HS code, title, category, import-dependence flag, typical margin (bp), consumption trend.
- `tenders` — ref number (unique), portal source, authority, title, estimated value, EMD, deadline, status, raw payload.
- `trade_flows` — HS code, year, import/export, partner ISO, INR paise value, quantity/unit, source. Unique on `(hs_code, year, trade_type, partner, source)`.
- `opportunities` — type, stage, linked company/product/tender, factor scores, financial snapshot, full assumption JSON.
- `evidence_records` — claim text, source type, source name/URI, raw snippet, capture timestamp, confidence level + score. Linked to opportunity/company/tender/product.

---

## 4. Deterministic formulas (implemented exactly)

All inputs are integers; rounding is half-away-from-zero.

**Landed cost per unit**

```
BCD    = round(CIF × bcd_rate_bp / 10,000)
SWS    = round(BCD × sws_rate_bp / 10,000)          // default 10% of BCD
Landed = CIF + BCD + SWS + port_handling + additional_duty
```

**Gross operating margin**

```
Gross margin = Selling price − Landed cost
Margin %     = round((Selling − Landed) × 10,000 / Selling)   // basis points
```

**Working capital**

```
CCC = receivable_days + stock_days − payable_days
Working capital = round(CCC × monthly_COGS / 30)
```

**Opportunity score (weights must total 10,000 bp)**

| Factor | Weight | Polarity |
|---|---|---|
| Demand | 20% | 100 = strongest verified demand |
| Revenue | 15% | derived from monthly revenue tiers |
| Margin | 15% | derived from computed margin % |
| Competition | 10% | 100 = least pressure |
| Entry | 10% | 100 = easiest entry |
| Capital | 10% | derived from WC ÷ monthly revenue |
| Repeat | 10% | 100 = most recurring |
| Risk | 10% | 100 = lowest risk |

Contributions are accumulated in hundredths of a point, then rounded **once**. Bands:
`PRIORITY ≥80`, `STRONG ≥65`, `WATCH ≥50`, otherwise `PASS`.

Example: the unit tests assert a deal with CIF ₹1,000, 10% BCD, 10% SWS and ₹50 handling
lands at exactly **₹1,160.00**, scores **61** for the fixture factor set, and matches across a
sweep of hundreds of deal permutations.

---

## 5. Evidence & traceability

Every opportunity created through the UI/API receives four HIGH-confidence
`DERIVED_CALCULATION` citations (landed cost, margin, working capital, score) plus any
linked-company, product and tender citations. Each has:

- source type (`API_FEED`, `CSV_INGEST`, `MANUAL`, `DERIVED_CALCULATION`, `TEST_FIXTURE`)
- source name and URI
- raw capture snippet
- UTC capture timestamp
- confidence level and 0–100 score

The pipeline drawer and company dossier render these records, including a raw-capture
expander. Stage changes also write an audit citation.

---

## 6. Data sources & configuration

Copy `.env.example` to `.env` and fill only what you need.

| Variable | Purpose | Cost / access |
|---|---|---|
| `DATABASE_URL` | SQLite file (default) or PostgreSQL URL | free |
| `UN_COMTRADE_API_KEY` | Full HS-6 bilateral flows (optional) | free account/key; rate-limited |
| `UN_COMTRADE_PUBLIC_PREVIEW` | Keyless capped preview (enabled) | free; capped/rate-limited |
| `TRADE_FX_USD_INR` | Explicit USD→INR reference rate | your assumption |
| `CPPP_RSS_URL` | Authorised RSS/Atom/XML tender feed | portal blocked/retired; see below |
| `PIPEWORX_ENABLED` | Enable the Pipeworx tender gateway | free |
| `PIPEWORX_API_KEY` | Optional free account key (raises ~50 to ~200 calls/day) | free |
| `PIPEWORX_BASE_URL` | Gateway base URL override | free |
| `NOMINATIM_URL` + `OVERPASS_URL` | Live buyer/business discovery | free; fair-use limits |
| `LIVE_TRADE_HS_CODES` | HS watchlist for the worker | your choice |
| `LIVE_SYNC_INTERVAL_MS` | Optional interval only if you manually start `live:watch` | your choice |
| `GOOGLE_PLACES_API_KEY` | Buyer discovery upgrade | **paid API** (~USD 32/1k Text Search requests; verify) |
| `GOOGLE_CSE_API_KEY` + `GOOGLE_CSE_ID` | Web discovery upgrade | 100 free queries/day, then ~USD 5/1k |
| `ALLOW_TEST_FIXTURES` | Enables explicit fixture buttons | currently `false` |

**CPPP reality:** the legacy RSS endpoint returns HTTP 404. The migration is a JavaScript
SPA whose internal tender API (`/cppp/cpppapi/...`) requires an encrypted, token-bearing
request body. Reverse-engineering or bypassing that protection is not shipped. Instead,
BidZilla uses the **Pipeworx India Tenders** HTTP gateway (MIT/open-source MCP integration)
which reads the official GePNIC/CPPP pages. It is an independent, unofficial aggregator with
a keyless cap (~50 calls/day; free account ~200). Tender notices are stored with MEDIUM
confidence and must be verified on the official portal. Saved XML and authorised feeds remain
supported. See `docs/SOURCES_RESEARCH.md` and `docs/DATA_SOURCES.md`.

**Live mode:** use the dashboard **Sync live data** button (or `npm run live:sync`) while the
app is on. It calls the official keyless Comtrade preview for the HS watchlist, validates
rows, replaces the previous preview snapshot, and discards stale or duplicate partner-year
rows. There is no background worker by default, so BidZilla consumes no CPU when PowerStation
has switched it off. OpenStreetMap, Pipeworx and Gujarat portals are on-demand (fair-use/rate-
limit constraints); do not poll them in a loop.

**Lifecycle:** PowerStation is the single lifecycle owner. It starts/stops BidZilla's
LaunchAgent (`com.bidzilla.server`) and reports CPU/memory/logs. Do not run a second dev
server, `screen`, or a background supervisor. Live sync is manual (`npm run live:sync`); no
watcher runs by default. See `docs/POWERSTATION.md`.

**Backups:** manual with `npm run backup` (SQLite `.backup`, 14-day retention). Run it while
the app is on or off; SQLite handles a consistent snapshot.

**PostgreSQL switch:** set `provider = "postgresql"` in `prisma/schema.prisma`, set
`DATABASE_URL="postgresql://user:pass@localhost:5432/bidzilla?schema=public"`, then
`npx prisma db push` and `npm run db:seed` (optional). SQLite remains the zero-infrastructure
default.

### Getting credentials (optional integrations)

1. **UN Comtrade (optional):** the keyless preview works now. For full partner coverage,
   create a free account at <https://comtradeplus.un.org/>, open the developer portal
   (<https://comtradedeveloper.un.org/>), subscribe to the free plan and copy the
   subscription key into `UN_COMTRADE_API_KEY`.
2. **Google Places (New):** create/select a Google Cloud project, enable **Places API
   (New)**, attach a billing account, create an API key and restrict it to Places API. Put it
   in `GOOGLE_PLACES_API_KEY`. Text Search is a paid SKU; review current pricing before use.
3. **Google Custom Search:** create a search engine at
   <https://programmablesearchengine.google.com/>, enable the **Custom Search API** in Google
   Cloud, create a key, and set `GOOGLE_CSE_API_KEY` plus the engine ID as `GOOGLE_CSE_ID`.
4. **Pipeworx India Tenders (optional):** keyless access works now (~50 calls/day). For
   ~200 calls/day, create a free account at <https://pipeworx.io/signup> and set
   `PIPEWORX_API_KEY`. It is an independent gateway over official CPPP/GePNIC pages; verify
   notices on the official portal.
5. **CPPP:** there is no key. Set `CPPP_RSS_URL` only if you have an authorised feed, or use
   the saved-XML ingest in Tender Hunter. The legacy public RSS URL is retired.
6. **OpenStreetMap:** no key. Attribution (© OpenStreetMap contributors, ODbL) is shown in
   Buyer Discovery. Results are crowd-sourced and LOW confidence; search on demand only.
7. **Company registry / GST:** not automated. Use the manual links in Company Intelligence.

No paid subscription was purchased during this build; Google adapters remain disabled until
you add a key. Comtrade preview and OSM require no key.

---

## 7. Key routes & API

Pages: `/`, `/product-master`, `/evaluator`, `/pipeline`, `/trade-intelligence`,
`/tender-hunter`, `/gujarat-tenders`, `/buyer-discovery`, `/company-intelligence`.

Route handlers (JSON, no auth — local only):

| Method & path | Purpose |
|---|---|
| `GET/POST /api/opportunities` | list / create (server recomputes financials) |
| `GET/POST /api/products` | product master list / upsert |
| `POST /api/products/import` | validated product CSV import |
| `POST /api/companies/import` | validated buyer CSV import |
| `PATCH /api/companies/:id` | notes, contact fields, analyst verification |
| `POST /api/evidence` | manual evidence for company/opportunity/tender/product |
| `POST /api/tenders/live` | live CPPP search via Pipeworx |
| `POST /api/tenders/gujarat` | live VMC + Gujarat nProcure pull |
| `GET /api/health` | DB, counts, adapters, PowerStation lifecycle |
| `PATCH /api/opportunities/:id` | move pipeline stage, writes audit evidence |
| `GET /api/trade?hsCode=` | deduplicated trade aggregate |
| `POST /api/trade/fetch` | live Comtrade fetch for one HS code |
| `POST /api/trade/sync` | manual watchlist sync (dashboard button) |
| `POST /api/trade/ingest` | DGCIS CSV parse + upsert |
| `POST /api/tenders/ingest` | live feed, pasted XML, or explicit fixture |
| `GET/POST /api/companies` | directory search / save discovered prospect |
| `POST /api/buyers/search` | configured Google adapters |
| `POST /api/buyers/fixture` | explicit `[TEST_FIXTURE]` only |

---

## 8. Verification performed

- `npm run dev` starts on **http://localhost:4444** (Next.js 14.2.35).
- All seven pages return HTTP 200 with zero browser console errors.
- Deal saved via the API and via the actual UI; rendered live recalculation matched exact
  expected values (CIF ₹100 + 10% BCD + 1% SWS + ₹3.50 handling → ₹114.50 landed;
  23.67% margin at ₹150 selling).
- Saved opportunity persisted across a full page reload; pipeline stage change persisted and
  appended an audit citation.
- DGCIS CSV ingest wrote 2 validated rows; invalid rows were rejected with line numbers.
- RSS/XML tender ingest accepted a valid notice (₹1.25 Cr value, ₹2.5 L EMD, IST deadline
  correctly converted to UTC) and rejected a notice missing reference/authority.
- Live keyless Comtrade sync wrote **2,947 real bilateral rows** across HS 901839 (711),
  901890 (784), 300490 (878) and 300215 (574) for 2023–2025. HS 382200 and 902780 returned
  zero rows from the preview and were kept empty rather than synthesized. The trade page
  shows US as the top 901839 supplier and an 11.16% import CAGR.
- Live OpenStreetMap search for “medical distributor, Ahmedabad” returned 19 real POIs
  (hospitals, pharmacies, companies) with ODbL attribution; results were not auto-saved
  because discovery is not verified buying intent.
- Buyer search with no Google keys still returns live OSM candidates; a provider with no
  data returns zero and a warning.
- `npm test`: **49/49 passing**; `npx tsc --noEmit` clean; `npm run build` passing.
- Live Pipeworx fetch stored 11 real central CPPP notices with EMD/deadlines; Gujarat pull
  stored 3,494 official VMC + nProcure notices (30-day closing window); product master has 6
  products linked to 2,947 live trade rows; 10 OSM companies and 3 scenario deals are loaded.
- PowerStation start/stop of the BidZilla agent was tested; `/api/health` returns `200 ok`.
  (First start can take ~30s while Next compiles.)

---

## 9. Honest limitations / deferred features

1. **Authentication & multi-user:** none. The app binds to localhost and is designed for a
   single analyst. Do not expose port 4444 to an untrusted network without adding auth,
   CSRF protection, rate limits and TLS.
2. **CPPP live access:** the SPA's internal API is encrypted/token-gated; the legacy RSS is
   gone. Live fetch therefore has no safe public path. Real alternatives: authorised XML
   from a state/central portal, a licensed tender-data provider, or manually saved XML.
   Bypassing the API protection was deliberately not shipped.
3. **Buyer intent:** OpenStreetMap, Google Places and CSE identify businesses, not confirmed
   buyers. No employee/turnover data is invented; these fields stay empty when the source
   lacks them. OSM is crowd-sourced with uneven B2B coverage and LOW confidence. Google
   Places caching terms restrict long-term storage of listing content — save only qualified
   leads and re-verify contacts. OSM/Nominatim/Overpass are used on demand, never polled.
4. **Importer identity:** Comtrade/DGCIS provide macro values, not company-level importer
   names. Identifying importers requires customs/bill-of-entry data (not publicly available)
   or paid trade-intelligence providers.
5. **Domestic consumption:** no production/consumption series is integrated. “Import
   dependence” is a trade ratio; consumption trend is only shown when present in the product
   master (seeded values are fixtures).
6. **Company registry status:** MCA21/GST checks are manual links, not API lookups. No
   legal status, GST filing status or litigation data is asserted.
7. **Document extraction/OCR:** not implemented. Tender detail documents are not
   downloaded/parsed. This is required before claiming document-level extraction.
8. **AI assistance:** intentionally absent. An LLM must never do the arithmetic; future AI
   can assist summarisation/extraction with mandatory human review and citations.
9. **Background processing:** ingest is synchronous. Bulk DGCIS files are capped at 5 MB in
   the UI; large imports need a worker/queue.
10. **Seed fixtures:** `npm run db:seed` destroys existing rows and must not be run on the
    live database. Fixtures are labelled but should not be mixed with live data.
11. **Scenario deals:** the three loaded pipeline deals use real OSM-discovered companies but
    **analyst-assumed** CIF/selling/volume/credit inputs. They are planning scenarios, not
    quotes or confirmed orders; each carries a LOW-confidence assumption citation.
12. **Third-party gateways:** Pipeworx is unofficial and rate-limited; OSM is crowd-sourced.
    Neither is a substitute for verifying on the official portal or company website.
11. **Export/backup:** no report export or scheduled backup yet. SQLite file is the database.

See `docs/PLAN.md` for sequencing of these gaps and acceptance criteria.

---

## 10. Project layout

```
Bidzilla/
├── prisma/
│   ├── schema.prisma          # relational schema, SQLite default
│   └── seed.ts                # explicitly labelled fixtures
├── src/app/
│   ├── page.tsx               # dashboard
│   ├── evaluator/             # deterministic workbench (client + server)
│   ├── pipeline/              # Kanban/list + evidence drawer
│   ├── trade-intelligence/    # HS-6 analytics + CSV ingest
│   ├── tender-hunter/         # feed/XML ingest + tender workflow
│   ├── buyer-discovery/       # Google adapters + save prospects
│   ├── company-intelligence/  # company dossier + evidence
│   └── api/                   # route handlers
├── src/lib/
│   ├── math/engine.ts         # pure financial + scoring engine
│   ├── adapters/              # trade, tenders, search (interfaces + impls)
│   ├── analytics/trade.ts     # aggregation, dedupe, CAGR
│   ├── services/              # persistence orchestration + evidence
│   ├── queries.ts             # server reads / DTOs
│   ├── serializers.ts         # BigInt/Date boundary mappers
│   └── domain.ts, format.ts   # vocabulary + exact INR formatting
├── scripts/live-sync.ts       # manual live trade refresh
├── scripts/backup-db.sh       # manual SQLite backup
├── docs/DATA_SOURCES.md
├── docs/PLAN.md
└── tests colocated as *.test.ts
```

---

## 11. Safety notes

- This is decision-support software. It does not verify duty rates, prices, buyer intent,
  counterparty credit or legal compliance. Attach source evidence before committing capital.
- Never bid or pay EMD based solely on ingested metadata; verify the official notice.
- Daily order of operations: configure a real feed → ingest → verify → evaluate → qualify →
  contact → record evidence.
