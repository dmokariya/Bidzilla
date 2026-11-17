"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2, PlusCircle } from "lucide-react";
import type { EvidenceDTO } from "@/lib/serializers";
import { Badge, Notice } from "@/components/ui";

export function EvidenceForm({
  target,
  onSaved,
  compact = false,
}: {
  target:
    | { opportunityId: string }
    | { companyId: string }
    | { tenderId: string }
    | { productId: string };
  onSaved?: (evidence: EvidenceDTO) => void;
  compact?: boolean;
}) {
  const router = useRouter();
  const [claimText, setClaimText] = useState("");
  const [sourceType, setSourceType] = useState("MANUAL");
  const [sourceName, setSourceName] = useState("");
  const [sourceUri, setSourceUri] = useState("");
  const [confidence, setConfidence] = useState("MEDIUM");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  const score = confidence === "HIGH" ? 85 : confidence === "LOW" ? 30 : 60;

  async function save() {
    setSaving(true);
    setError(null);
    setSaved(false);
    try {
      const response = await fetch("/api/evidence", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...target,
          claimText: claimText.trim(),
          dataSourceType: sourceType,
          sourceName: sourceName.trim() || undefined,
          sourceUri: sourceUri.trim() || undefined,
          confidenceLevel: confidence,
          confidenceScore: score,
        }),
      });
      const payload = (await response.json()) as { evidence?: EvidenceDTO; error?: string };
      if (!response.ok || !payload.evidence) {
        throw new Error(payload.error ?? `Save failed (HTTP ${response.status})`);
      }
      setClaimText("");
      setSourceUri("");
      setSourceName("");
      setSaved(true);
      onSaved?.(payload.evidence);
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to save evidence.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className={compact ? "space-y-2" : "space-y-2.5"}>
      <div>
        <label className="field-label">Claim / finding</label>
        <textarea
          className="input min-h-[64px] resize-y text-[11px]"
          value={claimText}
          onChange={(event) => setClaimText(event.target.value)}
          placeholder="What did you verify? e.g. Company website lists IV consumables in its catalog."
        />
      </div>
      <div className="grid gap-2 sm:grid-cols-3">
        <div>
          <label className="field-label">Source type</label>
          <select className="select" value={sourceType} onChange={(event) => setSourceType(event.target.value)}>
            <option value="MANUAL">Manual / call note</option>
            <option value="API_FEED">API feed</option>
            <option value="CSV_INGEST">CSV ingest</option>
          </select>
        </div>
        <div>
          <label className="field-label">Confidence</label>
          <select className="select" value={confidence} onChange={(event) => setConfidence(event.target.value)}>
            <option value="HIGH">High</option>
            <option value="MEDIUM">Medium</option>
            <option value="LOW">Low</option>
          </select>
        </div>
        <div>
          <label className="field-label">Source name</label>
          <input
            className="input"
            value={sourceName}
            onChange={(event) => setSourceName(event.target.value)}
            placeholder="Company website / call"
          />
        </div>
      </div>
      <div>
        <label className="field-label">Source URL</label>
        <input
          className="input"
          value={sourceUri}
          onChange={(event) => setSourceUri(event.target.value)}
          placeholder="https://…"
        />
      </div>
      <div className="flex items-center justify-between gap-2">
        <span className="font-mono text-[9px] text-terminal-faint">
          {score}/100 confidence · written to evidence_records
        </span>
        <button
          type="button"
          className="btn-secondary"
          disabled={saving || claimText.trim().length < 5}
          onClick={save}
        >
          {saving ? <Loader2 size={11} className="animate-spin" /> : <PlusCircle size={11} />}
          {saving ? "Saving…" : "Add evidence"}
        </button>
      </div>
      {saved ? (
        <Badge tone="accent">Evidence saved</Badge>
      ) : null}
      {error ? <Notice tone="danger" title="Evidence failed">{error}</Notice> : null}
    </div>
  );
}
