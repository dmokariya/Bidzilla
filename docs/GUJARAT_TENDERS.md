# Gujarat & Vadodara Tenders

BidZilla has a dedicated **Gujarat Desk** at `/gujarat-tenders` and a live pull route
`POST /api/tenders/gujarat`.

## Sources

| Source | Public endpoint | What it provides |
|---|---|---|
| **Vadodara Municipal Corporation (VMC)** | `https://vmc.gov.in/TenderDetails.aspx` | P.R.O. number, department, full tender title, issue/end/document dates, PDF link |
| **Gujarat nProcure** | `https://tender.nprocure.com` → public **Tender Closing Report** | Tender ID, notice number, type, department group, closing date/time |

Both are official public pages, no login or CAPTCHA bypass. nProcure runs on NIC GePNIC-style
infrastructure; VMC is IIS/ASP.NET.

## Current pull (17 Nov 2026)

- **3,494 Gujarat/Vadodara notices** in the 30-day closing window:
  - **98 VMC Vadodara** rows (active VMC table; full titles/PDFs)
  - **3,396 Gujarat nProcure** rows (state-wide closing reports)
- Plus 11 central CPPP notices from the Pipeworx gateway in the general Tender Hunter.
- Total tender table: **3,505**.

Counts change as tenders close and new ones publish.

## How it works

### VMC

1. Fetch `TenderDetails.aspx` with a browser-like User-Agent and VMC referer.
2. Strip HTML comments, read `<tr class="P-content">` rows.
3. Extract P.R.O. number, department, title/PDF, dates.
4. Filter out deadlines that have already passed.
5. Store as `portalSource = "VMC Vadodara"`, state Gujarat, reference `VMC/<P.R.O.>`.

### Gujarat nProcure

1. For each date in the selected window (1–60 days), POST `requestedDate=YYYY-MM-DD` to
   `/beforeLoginBidSubmissionClosingReport`.
2. Parse department group rows (single full-width cell) followed by 5-cell tender rows:
   serial, tender ID, notice, type, closing time.
3. Store as `portalSource = "Gujarat nProcure"`, reference `GJ/<tenderId>`, deadline in IST.
4. Deduplicate by tender reference and drop deadlines that have passed.

**TLS note:** nProcure serves an incomplete certificate chain that Node/undici rejects while
the macOS trust store (and `curl`) validates it. The adapter uses the system `curl` for this
one official endpoint with `execFile` (no shell, fixed arguments) instead of disabling TLS
verification.

## Metadata limits (important)

The nProcure **public closing report does not publish**:

- descriptive tender titles (only notice/type),
- EMD amount,
- tender value,
- full document links.

BidZilla leaves those fields blank rather than inventing them. Use the nProcure tender ID on
the portal to verify details. VMC rows do include titles and PDF links.

## UI

- Sidebar → **Gujarat Desk** (`/gujarat-tenders`).
- Filters: keyword, authority, VMC/nProcure source, **Vadodara only**, pagination (50/page).
- Live pull panel: closing window 1/7/15/30/60 days, VMC and/or nProcure, Vadodara-only.
- Rows show source, reference, title (or notice), authority, deadline, EMD (if published),
  source link and **Evaluate** → Deal Evaluator.

## Refresh

With BidZilla started through **PowerStation**, either:

```bash
# UI: Gujarat Desk → Pull live → choose window
```

or API:

```bash
curl -X POST http://localhost:4444/api/tenders/gujarat \
  -H 'Content-Type: application/json' \
  -d '{"days":30,"vadodaraOnly":false,"includeVmc":true,"includeState":true}'
```

For Vadodara only:

```bash
curl -X POST http://localhost:4444/api/tenders/gujarat \
  -H 'Content-Type: application/json' \
  -d '{"days":30,"vadodaraOnly":true,"includeVmc":true,"includeState":true}'
```

A 30-day sweep currently takes ~18 seconds and replaces/updates rows in bulk. It does not run
in the background; PowerStation controls when the app (and CPU) is on.

## Coverage caveat

“All Gujarat tenders” here means **all active notices visible in the selected closing-date
window** on these two official public sources. It is not the complete historical archive and
may exclude notices published only on other state portals or GeM. Use a larger window for
broader coverage, and always verify on the official portal before bidding.

## Code

- Adapter: `src/lib/adapters/tenders/gujarat.ts`
- API: `src/app/api/tenders/gujarat/route.ts`
- UI: `src/app/gujarat-tenders/`
- Tests: `src/lib/adapters/tenders/gujarat.test.ts`
