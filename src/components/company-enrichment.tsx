"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { CheckCircle2, Loader2, Save, ShieldCheck } from "lucide-react";
import { EvidenceForm } from "@/components/evidence-form";
import { Badge, Notice } from "@/components/ui";

export function CompanyEnrichment({
  companyId,
  initialNotes,
  initialVerified,
}: {
  companyId: string;
  initialNotes: string | null;
  initialVerified: boolean;
}) {
  const router = useRouter();
  const [notes, setNotes] = useState(initialNotes ?? "");
  const [verified, setVerified] = useState(initialVerified);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function save() {
    setSaving(true);
    setError(null);
    setMessage(null);
    try {
      const response = await fetch(`/api/companies/${companyId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ notes, verified }),
      });
      const payload = (await response.json()) as { error?: string };
      if (!response.ok) throw new Error(payload.error ?? `Save failed (HTTP ${response.status})`);
      setMessage("Company notes and verification state saved.");
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to save company.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-3">
      <div>
        <label className="field-label">Qualification notes</label>
        <textarea
          className="input min-h-[80px] resize-y text-[11px]"
          value={notes}
          onChange={(event) => setNotes(event.target.value)}
          placeholder="Call outcome, contact person, catalog fit, payment terms…"
        />
      </div>
      <label className="flex cursor-pointer items-center gap-2 text-[11px] text-terminal-muted">
        <input
          type="checkbox"
          checked={verified}
          onChange={(event) => setVerified(event.target.checked)}
          className="h-3.5 w-3.5 accent-[#25d3a4]"
        />
        <ShieldCheck size={12} className={verified ? "text-terminal-accent" : "text-terminal-faint"} />
        Mark as analyst-verified (writes an audit citation)
      </label>
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" className="btn-secondary" onClick={save} disabled={saving}>
          {saving ? <Loader2 size={11} className="animate-spin" /> : <Save size={11} />}
          {saving ? "Saving…" : "Save notes"}
        </button>
        {verified ? <Badge tone="accent"><CheckCircle2 size={9} /> verified</Badge> : <Badge tone="amber">unverified</Badge>}
      </div>
      {message ? <Notice tone="accent">{message}</Notice> : null}
      {error ? <Notice tone="danger">{error}</Notice> : null}

      <div className="border-t border-terminal-line pt-3">
        <div className="mb-2 font-mono text-[9px] uppercase tracking-wider text-terminal-faint">
          Add manual evidence
        </div>
        <EvidenceForm target={{ companyId }} compact />
      </div>
    </div>
  );
}
