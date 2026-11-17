# Data Source Validation — BidZilla

**Research date:** 17 November 2026. Access, pricing and terms change; verify before
committing spend. This file records what was tested, what was not, and what the adapter does
when a source is unavailable. GitHub/MCP/skills research and provider alternatives:
**[SOURCES_RESEARCH.md](SOURCES_RESEARCH.md)**.

## 1. Summary matrix

| Source | Access method | Auth / cost | Coverage | Reliability | Implemented? | Main limitation |
|---|---|---|---|---|---|---|
| **UN Comtrade v1** | REST API, HS-6, annual | **Keyless public preview works**; full key is free | Bilateral goods trade, annual, reporter/partner/HS | Official UN data; reporting lag/revisions | Yes (`trade/comtrade.ts`), two modes | Preview is capped (1 period/call, truncated import partners); no importer identities |
| **OpenStreetMap (Nominatim + Overpass)** | Public REST/Overpass QL | **Free, keyless**; fair-use limits | Business/hospital/pharmacy POIs by area and name | Crowd-sourced, uneven B2B coverage | Yes (`search/osm.ts`), on demand | LOW confidence; not buying intent; ODbL attribution required |
| **DGCIS / tradestat.commerce.gov.in** | Manual CSV/XLS bulk download | Free government portal (registration may apply for some reports) | Indian 8-digit tariff, partner, value, quantity | Official; release cadence varies | Yes, CSV ingest (`trade/dgcis.ts`) | No documented public API; manual download; value units/columns vary by report |
| **CPPP / eprocure.gov.in** | Portal XML/RSS, authorised feed, or Pipeworx gateway | Free; SPA API encrypted/token-gated | Central/state tenders, refs, deadlines, EMD | Official data; aggregator adds a dependency | Generic parser + **Pipeworx live provider** | Third-party gateway is unofficial and rate-limited; verify official notice |
| **Pipeworx India Tenders** | HTTP/MCP gateway over GePNIC/CPPP | Keyless ~50 calls/day; free account ~200/day | Central CPPP, CPSE, Defence, 9 state GePNIC portals | Parsed from official pages; independent service | Yes (`tenders/pipeworx.ts`) | Unofficial; no SLA; EMD/value may be unpublished |
| **Vadodara Municipal Corporation** | Public `TenderDetails.aspx` HTML table | Free, no login | VMC active tenders: title, P.R.O., department, dates, PDF | Official municipal source | Yes (`tenders/gujarat.ts`) | Municipal only; current table |
| **Gujarat nProcure** | Public tender closing report by date | Free, no login | Gujarat state closing notices: ID, notice, type, department, deadline | Official state e-procurement | Yes (`tenders/gujarat.ts`) | Public report omits title/EMD/value; 30-day window |
| **GeM** | Seller portal | Free registration | Government marketplace bids | Official | No | No public tender API; requires seller onboarding |
| **Google Places API (New)** | Text Search REST | **Paid**, API key + billing; ~USD 32/1,000 Text Search Pro requests at time of writing | Businesses, addresses, phone, website, type, rating | High-quality business listings, not buying intent | Yes (`search/places.ts`), config-gated | No headcount/turnover; caching restrictions; max 60 results/query |
| **Google Custom Search JSON API** | REST | 100 queries/day free; then ~USD 5/1,000, max 10k/day | Web pages/snippets | Mixed; not a company registry | Yes (`search/cse.ts`), config-gated | Low-confidence leads; snippets ≠ verified facts |
| **MCA21 / GST** | Web portals | Free manual lookup; paid KYC APIs require contracts | Company incorporation, GST status | Authoritative for identity | No API integration; manual links only | No free, stable public API; contract/legal review required |
| **AI provider** | None | — | — | — | Deliberately not used | Financial arithmetic and scoring must remain deterministic |

## 2. Source-by-source notes

### 2.1 UN Comtrade v1

- **Docs:** https://comtradeapi.un.org/ and https://comtradeplus.un.org/en/api-docs
- **Authenticated endpoint:** `GET /data/v1/get/C/A/HS` with `Ocp-Apim-Subscription-Key`.
  A free account/key is available; premium plans exist. **Verify current limits.**
- **Keyless endpoint used:** `GET /public/v1/preview/C/A/HS`. Tested live on 17 Nov 2026:
  HTTP 200, real India HS-6 values, no key. Limits observed:
  - one period per request (`Maximum number of periods for preview is 1`);
  - import flow capped at ~50 partner rows (the export flow returned 192);
  - descriptions stripped (`partnerDesc`/`reporterDesc` null);
  - HTTP 429 at more than ~1 request/second;
  - country names resolved from the official `partnerAreas.json` reference.
- **What BidZilla does:** requests one year at a time with a 1.3s gap, drops the World
  aggregate (partner 0) to avoid double counting, resolves partner ISO/name from the official
  reference, converts USD→INR with the configured rate, stores integer paise plus the raw
  row, and **replaces the previous preview snapshot** each cycle so stale/duplicate rows are
  discarded.
- **Caveats:** preview is a capped sample of official data, not the full dataset. Annual
  reporting lag, revisions, re-exports, FX assumptions; the UI labels “import dependence” as
  a trade ratio, not proof of a domestic supply gap. A free key removes the caps.
- **Cost:** keyless preview is free; authenticated free tier is free for normal analyst use.

### 2.2 DGCIS bulk CSV

- **Portal:** https://tradestat.commerce.gov.in/ (DGCI&S, Ministry of Commerce).
- **Access:** manual download of commodity-wise trade data; no documented JSON/REST API.
  Column names and units differ by report; therefore BidZilla requires an explicit,
  documented CSV contract rather than guessing.
- **Accepted columns:** `hs_code` (6–8 digits), `year`, `trade_type` (IMPORT/EXPORT),
  `partner_country_iso`, optional name/quantity/unit/source, and `value_inr` (rupees, ≤2
  decimals) or `value_inr_paise`.
- **Behaviour:** validates every row, aggregates 8-digit codes to **HS-6**, rejects invalid
  rows with line numbers, never converts USD implicitly, upserts on
  `(HS6, year, flow, partner, source)`.
- **Caveats:** DGCIS values may be in different units in different reports; the analyst must
  confirm before export. Data licensing/redistribution terms should be checked before
  sharing derived datasets.

### 2.3 CPPP / eprocure.gov.in (important)

- The historical endpoints tested:
  - `https://eprocure.gov.in/cppp/rssdlds?type=active` → **HTTP 404**
  - `https://eprocure.gov.in/cppp/latestactivetendersnew/cpppdata` → **HTTP 404**
- `https://eprocure.gov.in/cppp` now serves a JavaScript SPA (GeM-CPPP). Its browser traffic
  calls a real API base: `https://eprocure.gov.in/cppp/cpppapi/...`, including
  `cpppTenderDetailsPublic/getCpppCentralTenderGried`. Direct POSTs with the apparent JSON
  payload returned HTTP 500 `Invalid request`; the SPA encrypts the payload with a
  token/session crypto layer before sending. **BidZilla does not reverse-engineer or bypass
  that protection.** The legacy GePNIC `/eprocure/app` search is HTML and form-driven;
  scraping it is brittle and may conflict with portal terms.
- **What ships:** a strict RSS/Atom/structured-XML parser with field extraction, validation,
  IST-aware date parsing, and explicit rejection reporting; **plus a Pipeworx live search
  adapter**. Pipeworx is an independent MIT-licensed MCP/HTTP gateway over the official
  GePNIC/CPPP pages. It is keyless-capped (~50 calls/day; free account ~200/day), so the UI
  fetches on demand only. Every notice is stored with a MEDIUM-confidence citation and must
  be verified on the official portal.
- **Pipeworx details used:** `POST /v1/tools/india_search_tenders` then one
  `POST /v1/tools/india_get_tender` per notice. Tested live on 17 Nov 2026: 5 real CPPP
  notices with EMD and deadlines. See `docs/SOURCES_RESEARCH.md`.
- **Realistic ways to get live tenders:**
  1. Use an authorised feed from a portal/provider you have permission to access.
  2. Save the portal’s XML export and paste it into Tender Hunter.
  3. Buy a licensed tender-data API (TenderTiger, BidAssist, etc.); pricing requires a quote.
  4. Onboard as a GeM seller and use the portal directly.
- **Cost:** free for manual/authorised XML; paid for commercial aggregators (quote-based).

### 2.4 Gujarat & Vadodara (official portals)

- **VMC:** `https://vmc.gov.in/TenderDetails.aspx` returns a public HTML table with full titles,
  P.R.O. numbers, departments, dates and PDF links. 98 active rows were parsed on 17 Nov 2026.
- **nProcure:** `https://tender.nprocure.com` is the Gujarat Government e-procurement portal.
  The public **Tender Closing Report** is fetched per closing date via
  `POST /beforeLoginBidSubmissionClosingReport` (`requestedDate=YYYY-MM-DD`). It exposes
  tender ID, notice, type, department group and closing time. **Titles, EMD and values are not
  in this public report** and are stored as null.
- **TLS:** nProcure serves an incomplete certificate chain that Node/undici rejects while the
  macOS trust store (and curl) validates. The adapter uses the system `curl` via `execFile`
  for this endpoint (no shell, fixed args) rather than disabling TLS verification.
- **Window:** 1–60 closing days, configurable. 30 days currently yields ~3,396 nProcure +
  98 VMC notices. This is not the complete historical archive; see
  `docs/GUJARAT_TENDERS.md`.
- **Cost:** free, official public pages. No login/CAPTCHA bypass.

### 2.5 Buyer discovery — OpenStreetMap (live, keyless)

- **Endpoints:** Nominatim (`/search`) for geocoding and Overpass (`/api/interpreter`) for
  POIs. No key required.
- **Tested live:** “medical distributor” in Ahmedabad returned 19 unique real POIs (hospitals,
  pharmacies, companies), including names, some phones and websites.
- **Implemented:** `src/lib/adapters/search/osm.ts`, provider `openstreetmap`, LOW confidence,
  source URI to the OSM object, ODbL attribution in the UI.
- **Limitations:** crowd-sourced and incomplete; B2B distributors are under-represented;
  a listing is not proof of buying intent; address/phone/website may be missing or stale.
- **Fair use:** one Nominatim request per search (cached 24h) and one Overpass query per
  explicit search. No background polling. Do not lower this to a loop.

### 2.6 Buyer discovery (Google)

**Places API (New) — Text Search**
- Docs: https://developers.google.com/maps/documentation/places/web-service/text-search
- Billing is per request, not per returned result. Text Search Pro was approximately
  **USD 32 per 1,000 requests** at research time (up to 20 results/request). Monthly free
  credits/tiers change; check the current pricing page before running bulk searches.
- Maximum 60 results per query (3 pages). BidZilla caps at 50 and reports when fewer are
  returned.
- **ToS risk:** caching/storing Places content is restricted (place IDs are the durable
  identifier; other content has limits). BidZilla saves a lead only on explicit user action,
  records the source, and does not claim the contact is verified. For durable CRM usage,
  verify details on the company’s own site and store that citation instead.
- Fields available: name, address, phone, website, primary type, business status, rating.
  **Not available:** employee count, turnover, purchase intent.

**Custom Search JSON API**
- Docs: https://developers.google.com/custom-search/v1/overview
- 100 free queries/day; paid ~USD 5/1,000 up to 10,000/day. Needs `GOOGLE_CSE_API_KEY` and
  `GOOGLE_CSE_ID`.
- Results are web pages, not company records. BidZilla marks them **LOW confidence** and
  never labels them confirmed buyers.

**Cost examples (illustrative, verify):**

| Usage | Approx. monthly cost |
|---|---|
| 100 buyer searches/month, 2 Places requests each, no free credit | ~USD 6.4 |
| 1,000 buyer searches/month, 2 requests each | ~USD 64 |
| 100 CSE queries/day | free (within 100/day) |
| Comtrade keyless preview | free |
| OpenStreetMap buyer search | free (fair use) |
| VMC + Gujarat nProcure tenders | free (official public pages) |
| Pipeworx keyless tender search | free (~50 calls/day) |
| Pipeworx free account | free (~200 calls/day) |
| Comtrade normal analyst volume with key | free tier |

These are external costs. BidZilla itself has no hosted infrastructure cost when run locally.

### 2.7 Company registry data

- **MCA21** company master data and **GST** taxpayer search are public web interfaces, not
  stable free APIs. Automating them may require permission, captchas or paid KYC contracts.
- BidZilla therefore shows **“operational status: unknown”** and links to manual checks. It
  does not assert that a company is active, GST-compliant or legitimate.
- Future option: integrate a licensed KYC/registry provider after legal and cost review;
  store raw responses as `API_FEED` evidence with timestamps.

### 2.8 AI

No AI model is called. This is deliberate:

- Financial arithmetic and scoring must be deterministic and testable.
- Company/tender extraction must be validated against a source, not “best guessed”.
- If AI is added later, use it for summarisation or assisted extraction with **mandatory
  human review**, preserve raw snippets, and never let it write financial fields.

## 3. Compliance and data-handling notes

- Prefer official APIs and permitted downloads. Respect robots.txt, terms of service and
  rate limits.
- Business contact data may still be personal data under India’s DPDP Act; use it for
  legitimate B2B outreach, minimise storage, and honour opt-outs.
- Do not redistribute paid provider data or Google Places content outside the licence.
- Keep `rawSnippet` only as long as needed for audit; it may contain contact details.
- Local SQLite contains all captured data in plaintext. Encrypt the disk and back up the
  file if it becomes operationally important.

## 4. Verification evidence

Commands run during this build (17 Nov 2026):

```bash
curl -I https://eprocure.gov.in/cppp/rssdlds?type=active        # HTTP 404
curl -I https://eprocure.gov.in/cppp/latestactivetendersnew/cpppdata  # HTTP 404
curl -I https://eprocure.gov.in/cppp                           # HTTP 200 (SPA shell)
```

Additional observations:

- CPPP SPA source references no public tender API endpoint in its client bundle.
- UN Comtrade and Google adapters were implemented against current documented request
  shapes but **could not be exercised without credentials**; their error paths, response
  normalisation and configuration gating are unit-tested or manually checked. No live
  payload is fabricated in tests.
- The Comtrade adapter’s partner filtering, FX conversion and warning reporting are
  deterministic and inspectable in `src/lib/adapters/trade/comtrade.ts`.
- Live verification:
  - keyless Comtrade 2023–2025 HS 901839: 711 rows stored, real aggregate, US top supplier;
  - HS 901890: 784 rows; HS 300490: 878; HS 300215: 574;
  - HS 382200 / 902780: API returned zero rows, so they remain empty (no synthesis);
  - OSM “medical distributor, Ahmedabad”: 19 real POIs; 10 were explicitly saved as
    LOW-confidence, unverified directory companies (no automatic bulk saving);
  - Pipeworx live search: 11 real central CPPP notices with EMD/deadlines persisted;
  - Gujarat pull: 3,494 official notices (98 VMC full title/PDF + 3,396 nProcure closing
    reports) in a 30-day window; VMC/nProcure evidence persisted;
  - CPPP SPA API direct request: HTTP 500 `Invalid request` (encrypted payload), so the
    direct API was not bypassed.
