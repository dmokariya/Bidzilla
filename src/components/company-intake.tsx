"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Building2, Loader2, PlusCircle, Upload } from "lucide-react";
import { COMPANY_CSV_TEMPLATE } from "@/lib/companies/csv";
import { Badge, Notice, Panel } from "@/components/ui";

type Feedback = { tone: "accent" | "amber" | "danger"; title: string; lines: string[] };

export function CompanyIntake() {
  const router = useRouter();
  const [manual, setManual] = useState({
    legalName: "",
    city: "",
    state: "",
    gstin: "",
    website: "",
    phone: "",
    businessType: "DISTRIBUTOR",
    isBuyer: true,
    isSupplier: false,
  });
  const [saving, setSaving] = useState(false);
  const [csv, setCsv] = useState("");
  const [importing, setImporting] = useState(false);
  const [feedback, setFeedback] = useState<Feedback | null>(null);

  async function addManual() {
    setSaving(true);
    setFeedback(null);
    try {
      const response = await fetch("/api/companies", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          legalName: manual.legalName.trim(),
          city: manual.city.trim() || undefined,
          state: manual.state.trim() || undefined,
          gstin: manual.gstin.trim() || undefined,
          website: manual.website.trim() || undefined,
          phone: manual.phone.trim() || undefined,
          businessType: manual.businessType.trim() || undefined,
          isBuyer: manual.isBuyer,
          isSupplier: manual.isSupplier,
          source: "MANUAL",
          sourceUri: "internal://company/manual",
          searchContext: "Manual directory entry",
          dataSourceType: "MANUAL",
          confidenceLevel: "MEDIUM",
          confidenceScore: 60,
        }),
      });
      const payload = (await response.json()) as { error?: string; duplicate?: boolean; company?: { legalName: string } };
      if (!response.ok || !payload.company) throw new Error(payload.error ?? `Save failed (HTTP ${response.status})`);
      setFeedback({
        tone: payload.duplicate ? "amber" : "accent",
        title: payload.duplicate ? "Already in directory" : "Company added",
        lines: [payload.company.legalName, "Qualification notes and evidence can be added from the dossier."],
      });
      setManual({ legalName: "", city: "", state: "", gstin: "", website: "", phone: "", businessType: "DISTRIBUTOR", isBuyer: true, isSupplier: false });
      router.refresh();
    } catch (error) {
      setFeedback({ tone: "danger", title: "Company save failed", lines: [error instanceof Error ? error.message : "Unknown error"] });
    } finally {
      setSaving(false);
    }
  }

  async function importCsv() {
    setImporting(true);
    setFeedback(null);
    try {
      const response = await fetch("/api/companies/import", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ csv }),
      });
      const payload = (await response.json()) as {
        error?: string;
        created?: number;
        duplicates?: number;
        rejected?: number;
        issues?: Array<{ line: number; message: string }>;
      };
      if (!response.ok) throw new Error(payload.error ?? `Import failed (HTTP ${response.status})`);
      setFeedback({
        tone: payload.rejected ? "amber" : "accent",
        title: `Directory import: ${payload.created ?? 0} created`,
        lines: [
          `${payload.duplicates ?? 0} duplicate(s) matched existing`,
          `${payload.rejected ?? 0} rejected`,
          ...(payload.issues ?? []).slice(0, 4).map((issue) => `line ${issue.line}: ${issue.message}`),
        ],
      });
      setCsv("");
      router.refresh();
    } catch (error) {
      setFeedback({ tone: "danger", title: "CSV import failed", lines: [error instanceof Error ? error.message : "Unknown error"] });
    } finally {
      setImporting(false);
    }
  }

  return (
    <Panel
      title="Directory intake"
      subtitle="Add a known company or import a verified buyer list. Every entry gets a citation."
      actions={<Badge tone="blue"><Building2 size={9} /> manual</Badge>}
    >
      <details open>
        <summary className="cursor-pointer font-mono text-[10px] uppercase tracking-wider text-terminal-muted">
          Add company manually
        </summary>
        <div className="mt-2 grid gap-2 sm:grid-cols-2">
          <input className="input sm:col-span-2" value={manual.legalName} onChange={(e) => setManual((c) => ({ ...c, legalName: e.target.value }))} placeholder="Legal name *" />
          <input className="input" value={manual.city} onChange={(e) => setManual((c) => ({ ...c, city: e.target.value }))} placeholder="City" />
          <input className="input" value={manual.state} onChange={(e) => setManual((c) => ({ ...c, state: e.target.value }))} placeholder="State" />
          <input className="input" value={manual.gstin} onChange={(e) => setManual((c) => ({ ...c, gstin: e.target.value }))} placeholder="GSTIN" />
          <input className="input" value={manual.businessType} onChange={(e) => setManual((c) => ({ ...c, businessType: e.target.value }))} placeholder="DISTRIBUTOR" />
          <input className="input" value={manual.website} onChange={(e) => setManual((c) => ({ ...c, website: e.target.value }))} placeholder="https://…" />
          <input className="input" value={manual.phone} onChange={(e) => setManual((c) => ({ ...c, phone: e.target.value }))} placeholder="Phone" />
        </div>
        <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
          <div className="flex gap-3 font-mono text-[10px] text-terminal-muted">
            <label className="flex items-center gap-1"><input type="checkbox" checked={manual.isBuyer} onChange={(e) => setManual((c) => ({ ...c, isBuyer: e.target.checked }))} /> buyer</label>
            <label className="flex items-center gap-1"><input type="checkbox" checked={manual.isSupplier} onChange={(e) => setManual((c) => ({ ...c, isSupplier: e.target.checked }))} /> supplier</label>
          </div>
          <button type="button" className="btn-primary" disabled={saving || manual.legalName.trim().length < 2} onClick={addManual}>
            {saving ? <Loader2 size={11} className="animate-spin" /> : <PlusCircle size={11} />} Add company
          </button>
        </div>
      </details>

      <details className="mt-3 border-t border-terminal-line pt-3">
        <summary className="cursor-pointer font-mono text-[10px] uppercase tracking-wider text-terminal-muted">
          Import buyer CSV
        </summary>
        <textarea
          className="input mt-2 min-h-[120px] resize-y text-[10px]"
          value={csv}
          onChange={(event) => setCsv(event.target.value)}
          placeholder={COMPANY_CSV_TEMPLATE}
          spellCheck={false}
        />
        <div className="mt-2 flex items-center justify-between gap-2">
          <button type="button" className="btn-ghost" onClick={() => setCsv(COMPANY_CSV_TEMPLATE)}>Template</button>
          <button type="button" className="btn-secondary" disabled={importing || csv.trim().length < 10} onClick={importCsv}>
            {importing ? <Loader2 size={11} className="animate-spin" /> : <Upload size={11} />} Import CSV
          </button>
        </div>
      </details>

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
