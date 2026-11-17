"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2, RefreshCw } from "lucide-react";
import { Badge, Notice, Panel } from "@/components/ui";

type Feedback = { tone: "accent" | "amber" | "danger"; title: string; lines: string[] };

export function GujaratFetchPanel() {
  const router = useRouter();
  const [days, setDays] = useState(7);
  const [vadodaraOnly, setVadodaraOnly] = useState(false);
  const [includeVmc, setIncludeVmc] = useState(true);
  const [includeState, setIncludeState] = useState(true);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<Feedback | null>(null);

  async function fetchLive() {
    setBusy(true);
    setFeedback(null);
    try {
      const response = await fetch("/api/tenders/gujarat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ days, vadodaraOnly, includeVmc, includeState }),
      });
      const payload = (await response.json()) as {
        error?: string;
        fetched?: number;
        vmcCount?: number;
        stateCount?: number;
        created?: number;
        updated?: number;
        warnings?: string[];
        coverage?: { days: number; vadodaraOnly: boolean; sources: string[] };
      };
      if (!response.ok) throw new Error(payload.error ?? `Live fetch failed (HTTP ${response.status})`);
      setFeedback({
        tone: "accent",
        title: `Gujarat live fetch: ${payload.fetched ?? 0} notices`,
        lines: [
          `${payload.vmcCount ?? 0} VMC · ${payload.stateCount ?? 0} nProcure`,
          `${payload.created ?? 0} created · ${payload.updated ?? 0} updated`,
          `coverage: ${payload.coverage?.days ?? days} days · Vadodara only ${payload.coverage?.vadodaraOnly ? "yes" : "no"}`,
          ...(payload.warnings ?? []).slice(-4),
        ],
      });
      router.refresh();
    } catch (error) {
      setFeedback({
        tone: "danger",
        title: "Gujarat fetch failed",
        lines: [error instanceof Error ? error.message : "Unknown error"],
      });
    } finally {
      setBusy(false);
    }
  }

  return (
    <Panel
      title="Pull live Gujarat / Vadodara tenders"
      subtitle="Official VMC table + Gujarat nProcure public closing reports. No login."
      actions={<Badge tone="blue">official sources</Badge>}
    >
      <div className="grid gap-2 sm:grid-cols-4">
        <div>
          <label className="field-label" htmlFor="gujarat-days">Closing window</label>
          <select
            id="gujarat-days"
            className="select"
            value={days}
            onChange={(event) => setDays(Number(event.target.value))}
          >
            {[1, 7, 15, 30, 60].map((value) => (
              <option key={value} value={value}>{value} day{value === 1 ? "" : "s"}</option>
            ))}
          </select>
        </div>
        <label className="flex items-end gap-2 pb-2 text-[11px] text-terminal-muted">
          <input type="checkbox" checked={includeVmc} onChange={(e) => setIncludeVmc(e.target.checked)} />
          VMC Vadodara
        </label>
        <label className="flex items-end gap-2 pb-2 text-[11px] text-terminal-muted">
          <input type="checkbox" checked={includeState} onChange={(e) => setIncludeState(e.target.checked)} />
          Gujarat nProcure
        </label>
        <label className="flex items-end gap-2 pb-2 text-[11px] text-terminal-muted">
          <input type="checkbox" checked={vadodaraOnly} onChange={(e) => setVadodaraOnly(e.target.checked)} />
          Vadodara only
        </label>
      </div>
      <button
        type="button"
        className="btn-primary mt-2 w-full"
        disabled={busy || (!includeVmc && !includeState)}
        onClick={fetchLive}
      >
        {busy ? <Loader2 size={12} className="animate-spin" /> : <RefreshCw size={12} />}
        {busy ? "Fetching official Gujarat notices…" : `Fetch ${days}-day Gujarat tenders`}
      </button>
      <p className="mt-2 text-[9.5px] leading-relaxed text-terminal-faint">
        nProcure publishes closing reports without titles, EMD or values; those fields remain blank.
        VMC publishes titles and PDFs. A 30/60-day fetch can take a few minutes.
      </p>
      {feedback ? (
        <div className="mt-2">
          <Notice tone={feedback.tone} title={feedback.title}>
            <ul className="space-y-0.5">
              {feedback.lines.map((line, index) => <li key={index}>• {line}</li>)}
            </ul>
          </Notice>
        </div>
      ) : null}
    </Panel>
  );
}
