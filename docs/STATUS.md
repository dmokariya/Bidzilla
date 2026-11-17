# BidZilla — Current Status & Pending Work

**Updated:** 17 November 2026

## Running state

| Item | Value |
|---|---|
| Lifecycle owner | **PowerStation** (`PowerStation/apps.json`, app id `bidzilla`) |
| Start/stop | PowerStation UI <http://127.0.0.1:1111> |
| Port | 4444 |
| LaunchAgent | `com.bidzilla.server` (fixed `HOME`/`TMPDIR` in PowerStation's plist) |
| Database | SQLite `prisma/dev.db` |
| Background worker | **None by default** — live sync is manual to save CPU |
| Backups | Manual `npm run backup` → `.runtime/backups/` |

The app is intentionally switched off/on from PowerStation. Do not run a second dev server,
`screen`, `nohup`, or a supervisor.

## Data loaded

| Dataset | Count / coverage |
|---|---|
| Live trade rows | 2,947 (HS 901839/901890/300490/300215, 2023–2025) |
| Products | 6, linked to trade rows |
| Companies | 10 real OSM healthcare businesses (unverified, LOW confidence) |
| Gujarat/Vadodara tenders | 3,494 (98 VMC + 3,396 nProcure), 30-day closing window |
| Central tenders | 11 (Pipeworx/CPPP) |
| Total tenders | 3,505 |
| Scenario opportunities | 3 (assumptions explicitly cited as LOW confidence) |
| Fixture records | 0 |

## Working modules

- Product master CRUD + CSV import.
- Deal Evaluator (integer paise, deterministic scoring).
- Pipeline (Kanban/list, evidence drawer, stage audit).
- Trade Intelligence (Comtrade keyless preview, DGCIS CSV, CAGR/top suppliers).
- Central Tender Hunter (Pipeworx keyless gateway).
- **Gujarat Desk** (VMC full table + nProcure closing reports; Vadodara filter; pagination).
- Buyer Discovery (OSM keyless, manual entry, buyer CSV import, save/qualify).
- Company Intelligence (notes, verification, manual evidence, citations).
- Evidence API for company/opportunity/tender/product.
- PowerStation lifecycle + `/api/health`.

## Pending / limitations

1. **nProcure private details:** public closing reports expose no titles, EMD or values, and the
   search DataTable uses encrypted requests. We did not bypass it. Verify using tender IDs on
   the official portal. VMC rows do include titles/PDFs.
2. **Coverage is a window, not an archive:** Gujarat data is the selected 1–60 day closing
   window from VMC/nProcure. Other state portals and GeM may publish additional notices.
3. **Tender documents/OCR:** PDFs are linked, not downloaded/extracted. No OCR, clause
   extraction or human-review workflow yet.
4. **Buyer verification:** OSM companies are real but unverified and can be hospitals,
   pharmacies or colleges rather than distributors. Qualification is manual.
5. **Google/paid providers:** Places/CSE and paid tender/KYC/importer data remain optional;
   no credentials or commitments were created.
6. **Scenario deals:** financial inputs are planning assumptions, not quotes or confirmed
   orders.
7. **Backups:** manual. If desired, add a low-frequency launchd/cron job under PowerStation's
   lifecycle policy.
8. **Security:** no authentication. Localhost only; add auth/TLS before exposing 4444.
9. **Live freshness:** trade/tender data update when you press **Sync live data** (or run
   `npm run live:sync`) / pull a tender source. There is no background worker, so the app
   consumes no CPU while PowerStation has it switched off.
10. **Comtrade preview caps:** keyless mode is limited (one period/call, truncated import
    partners). A free Comtrade key removes caps.

## Commands

```bash
npm run live:sync        # refresh trade watchlist (manual; app can be on or off)
npm run backup           # consistent SQLite backup
npm run health           # only while app is running
npm test                 # 49 tests
npm run check            # typecheck + tests + production build
```

## Docs

- `README.md` — setup, modules, formulas, routes.
- `docs/POWERSTATION.md` — lifecycle ownership and plist details.
- `docs/GUJARAT_TENDERS.md` — sources, coverage, metadata limits, refresh.
- `docs/DATA_SOURCES.md` — source validation, costs, limitations.
- `docs/SOURCES_RESEARCH.md` — GitHub/MCP/skills research and decisions.
- `docs/PLAN.md` — architecture, milestones, acceptance log.
