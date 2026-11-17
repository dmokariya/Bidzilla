# Source & GitHub Research — November 2026

This document records the provider/skills research behind BidZilla's live-data choices.
It distinguishes what was tested from what is merely available commercially.

## 1. What was searched

- GitHub/MCP servers for Indian procurement and company data.
- Open Contracting Data Standard (OCDS) publications for India.
- data.gov.in procurement datasets.
- World Bank WITS API documentation.
- Official portal behaviour (CPPP/GePNIC, GeM, MCA/GST).

## 2. GitHub / MCP projects reviewed

| Project | What it is | Decision |
|---|---|---|
| [pipeworx-io/mcp-india-tenders](https://github.com/pipeworx-io/mcp-india-tenders) | MIT-licensed MCP/HTTP gateway over CPPP central, CPSE, Defence and nine state GePNIC portals. Keyless ~50 calls/day; free account ~200/day. | **Used** via its documented HTTP contract (`india_search_tenders`, `india_get_tender`). No third-party code was executed locally. |
| [switchr24/mcp-india-tenders](https://github.com/switchr24/mcp-india-tenders) | MCP server for CPPP/Rajasthan/Defence with OCDS output. | Reviewed README/claims; source paths returned 404 at review time. Not used. |
| [CivicDataLab/himachal-pradesh-health-procurement-OCDS](https://github.com/CivicDataLab/himachal-pradesh-health-procurement-OCDS) | Historical HP health procurement converted to OCDS (FY 2017–21). | Evaluated for OCDS parsing. Historical contracting data, not active deadlines; not loaded. |
| [Yash-Kavaiya/data-gov-in-mcp](https://github.com/Yash-Kavaiya/data-gov-in-mcp) | MCP wrapper for data.gov.in APIs. | data.gov.in requires a free API key; datasets like “Assam Public Procurement 2021–22” are historical. Not integrated. |
| [vx6Fid/TenderScraper](https://github.com/vx6Fid/TenderScraper) | Go scraper across 40+ Indian portals; captcha handling/document downloads. | Not used: scraping/captcha bypass is brittle and raises terms-of-service risk. |
| [Open Contracting Registry — India](https://data.open-contracting.org/en/publication/131) | OCDS datasets for Assam, Himachal Pradesh, etc. | Useful for historical market analysis; no current active-tender API. Not integrated. |

**Conclusion:** the most useful GitHub finding was Pipeworx's live tender gateway. No
third-party MCP server or skill repository was installed; BidZilla implements the HTTP
contracts directly with its own validation and evidence layer.

## 3. Live/keyless sources used

| Source | Endpoint | Limits/terms | What BidZilla does |
|---|---|---|---|
| UN Comtrade public preview | `comtradeapi.un.org/public/v1/preview/C/A/HS` | One period/request; import flow capped (~50 partners); ~1 req/sec; descriptions stripped | Live HS-6 trade flows; 1.3s spacing; partner reference from Comtrade; replaces stale snapshots |
| OpenStreetMap Nominatim + Overpass | `nominatim.openstreetmap.org`, `overpass-api.de` + mirrors | Fair use; no bulk polling; ODbL attribution | On-demand buyer/business discovery; LOW confidence; no auto-save |
| Pipeworx India Tenders | `gateway.pipeworx.io/v1/tools` | Keyless ~50 calls/day; free key ~200/day; unofficial aggregator | On-demand live CPPP search; 1 search + 1 detail call per notice; MEDIUM confidence |
| Vadodara Municipal Corporation | `vmc.gov.in/TenderDetails.aspx` | Free official page; no login | Parsed 98 active VMC tenders with titles/PDFs |
| Gujarat nProcure | `tender.nprocure.com` closing report | Free official page; no login; TLS chain needs curl | Parsed 3,396 state notices in a 30-day window; limited metadata |
| DGCIS CSV | tradestat.commerce.gov.in | Manual download; no public API | Validated CSV import, HS-8→HS-6 aggregation |
| data.gov.in | api.data.gov.in | Free API key required | Not integrated; historical procurement datasets only |

## 3b. Gujarat/Vadodara findings (17 Nov 2026)

- Pipeworx's `india_search_tenders` census exposes `central`, `cpse`, `defence`, Maharashtra,
  Tamil Nadu, Kerala, West Bengal, Rajasthan, Delhi, Coal India, IOCL and PMGSY — **not
  Gujarat**. Its all-portal latest feed tool was not available on the gateway (`unknown_tool`).
- The official Gujarat portal is **nProcure** (`tender.nprocure.com`), a GePNIC-style system.
  Its public `getTenderClosingData` calendar and
  `/beforeLoginBidSubmissionClosingReport` report are accessible without a login. They expose
  tender ID, notice, type, department and closing time only.
- The nProcure search DataTable (`/beforeLoginTenderTableList`) uses an encrypted request and
  encrypted response. We did not reverse-engineer it; the public closing report is sufficient
  for the current Gujarat Desk.
- **VMC** publishes a public tender table at `vmc.gov.in/TenderDetails.aspx` (the
  `/TenderNew/` path returns 403). With a browser UA + VMC referer it returns full titles,
  P.R.O. numbers, departments, dates and PDFs.
- nProcure's TLS chain is incomplete for Node; using system `curl` preserves certificate
  validation while making the request. Do not set `NODE_TLS_REJECT_UNAUTHORIZED=0`.

## 3c. PowerStation (not a data provider)

The user's **PowerStation** (`/Users/dinesh/Documents/GitHub/PowerStation`) is the lifecycle
owner for BidZilla: app id `bidzilla`, port 4444, LaunchAgent `com.bidzilla.server`. It starts
and stops the app so it consumes no CPU when off. BidZilla does not install a competing
supervisor. See `docs/POWERSTATION.md`.

## 4. Paid / optional providers (not purchased)

| Provider | Use | Approx. cost | Status |
|---|---|---|---|
| Google Places API (New) | B2B buyer listings, contacts, websites | ~USD 32 per 1,000 Text Search requests (verify) | Adapter ready; key optional |
| Google Custom Search | Web/catalog discovery | 100 queries/day free; ~USD 5/1,000 after | Adapter ready; key optional |
| Pipeworx account | Higher tender quota (200/day) | Free signup; verify premium tiers | Key optional |
| TenderTiger / BidAssist / licensed tender feeds | Broader/active tender coverage, document downloads | Quote-based | Not purchased; adapter could be added |
| OpenCorporates / Karza / Surepass | Company registry, GSTIN/KYC verification | Contract-based | Not purchased; manual verification links used |
| ITC Trade Map / Trade Data Monitor | Detailed trade and market data | Licence-based | Not purchased; Comtrade/DGCIS cover the baseline |
| GLEIF | LEI legal-entity verification | Free, keyless API | Not integrated (LEI coverage of Indian SMEs is thin) |

No paid subscription, API key or commitment was created during this build.

## 5. Source quality decisions

1. **Official vs aggregator:** Comtrade/OSM are direct primary sources. Pipeworx is an
   unofficial gateway over official portals; its notices are cited at MEDIUM confidence and
   the UI tells the user to verify on the official portal.
2. **No captcha bypass/scraping:** CPPP's SPA API is encrypted/token-gated. We did not
   reverse-engineer it. Pipeworx reads pages through its own permitted implementation.
3. **No auto-saving buyer leads:** OSM results are real but crowd-sourced. The operator must
   save and qualify them; saved companies carry LOW-confidence evidence and are unverified.
4. **Rate limits are product constraints:** live trade runs every 6 hours; OSM/Pipeworx are
   on-demand; no background polling of public fair-use endpoints.
5. **Financial assumptions are separate from source facts:** product margins and scenario
   deal inputs are analyst assumptions, written as evidence records, never presented as
   market prices.

## 6. Open gaps (external data)

- **Importer-level identities:** Comtrade/DGCIS are macro; customs bill-of-entry/importer
  data is not publicly available. Requires a paid trade-intelligence provider.
- **GST/MCA status:** no free stable API; paid KYC contracts or manual verification.
- **GeM bids:** GeM itself refused connections in Pipeworx testing; CPPP's GeM feed is the
  fallback. Coverage may be partial.
- **Tender documents/OCR:** not implemented; would require document download, storage,
  extraction and human review.
- **Company size/turnover:** not provided by OSM; Google Places also lacks headcount. Do not
  invent it.
