"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { ArrowRight, Loader2, PackagePlus, Save, Upload } from "lucide-react";
import { PRODUCT_CSV_TEMPLATE } from "@/lib/products/csv";
import { formatPctBpPlain } from "@/lib/format";
import { Badge, Notice, Panel, SourceTag } from "@/components/ui";

interface ProductRow {
  id: string;
  hsCode: string;
  title: string;
  category: string;
  unit: string;
  isImportDependent: boolean;
  typicalMarginBp: number;
  domesticConsumptionTrend: string | null;
  tradeFlows: number;
  opportunities: number;
}

type Feedback = { tone: "accent" | "amber" | "danger"; title: string; lines: string[] };

export function ProductMasterClient({
  initialProducts,
  liveHsCodes,
}: {
  initialProducts: ProductRow[];
  liveHsCodes: string[];
}) {
  const router = useRouter();
  const [form, setForm] = useState({
    hsCode: "",
    title: "",
    category: "",
    unit: "unit",
    margin: "20",
    importDependent: "yes",
    trend: "UNKNOWN",
    description: "",
  });
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<Feedback | null>(null);
  const [csv, setCsv] = useState("");
  const [importing, setImporting] = useState(false);

  const mapped = new Set(initialProducts.map((p) => p.hsCode));
  const unmapped = liveHsCodes.filter((hs) => !mapped.has(hs));

  async function saveProduct() {
    setSaving(true);
    setFeedback(null);
    try {
      const margin = Number(form.margin);
      if (!Number.isFinite(margin) || margin < 0 || margin > 100) {
        throw new Error("Margin must be between 0 and 100.");
      }
      const response = await fetch("/api/products", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          hsCode: form.hsCode.replace(/[^\d]/g, ""),
          title: form.title.trim(),
          category: form.category.trim(),
          unit: form.unit.trim() || "unit",
          description: form.description.trim() || undefined,
          isImportDependent: form.importDependent === "yes",
          typicalMarginBp: Math.round(margin * 100),
          domesticConsumptionTrend: form.trend,
        }),
      });
      const payload = (await response.json()) as {
        error?: string;
        product?: { created: boolean; title: string; hsCode: string };
      };
      if (!response.ok || !payload.product) {
        throw new Error(payload.error ?? `Save failed (HTTP ${response.status})`);
      }
      setFeedback({
        tone: "accent",
        title: `${payload.product.created ? "Created" : "Updated"} HS ${payload.product.hsCode}`,
        lines: [payload.product.title, "Evidence record written to product master."],
      });
      setForm({
        hsCode: "",
        title: "",
        category: "",
        unit: "unit",
        margin: "20",
        importDependent: "yes",
        trend: "UNKNOWN",
        description: "",
      });
      router.refresh();
    } catch (error) {
      setFeedback({
        tone: "danger",
        title: "Product save failed",
        lines: [error instanceof Error ? error.message : "Unknown error"],
      });
    } finally {
      setSaving(false);
    }
  }

  async function importCsv() {
    setImporting(true);
    setFeedback(null);
    try {
      const response = await fetch("/api/products/import", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ csv }),
      });
      const payload = (await response.json()) as {
        error?: string;
        created?: number;
        updated?: number;
        rejected?: number;
        issues?: Array<{ line: number; message: string }>;
      };
      if (!response.ok) throw new Error(payload.error ?? `Import failed (HTTP ${response.status})`);
      setFeedback({
        tone: payload.rejected ? "amber" : "accent",
        title: `Imported: ${payload.created ?? 0} created, ${payload.updated ?? 0} updated`,
        lines: [
          `${payload.rejected ?? 0} row(s) rejected`,
          ...(payload.issues ?? []).slice(0, 5).map((issue) => `line ${issue.line}: ${issue.message}`),
        ],
      });
      setCsv("");
      router.refresh();
    } catch (error) {
      setFeedback({
        tone: "danger",
        title: "CSV import failed",
        lines: [error instanceof Error ? error.message : "Unknown error"],
      });
    } finally {
      setImporting(false);
    }
  }

  return (
    <div className="grid gap-4 xl:grid-cols-12">
      <div className="space-y-4 xl:col-span-7">
        <Panel title="Product catalog" subtitle="One record per HS-6 code. Saving an existing HS code updates it.">
          {initialProducts.length === 0 ? (
            <p className="py-6 text-center text-[11px] text-terminal-faint">
              No products yet. Add one on the right or import a CSV.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>HS</th>
                    <th>Product</th>
                    <th>Category</th>
                    <th className="text-right">Margin</th>
                    <th className="text-right">Trade rows</th>
                    <th className="text-right">Deals</th>
                  </tr>
                </thead>
                <tbody>
                  {initialProducts.map((product) => (
                    <tr key={product.id}>
                      <td className="num text-terminal-accent">{product.hsCode}</td>
                      <td>
                        {product.title}
                        <div className="mt-0.5 flex flex-wrap gap-1 font-mono text-[9px] text-terminal-faint">
                          <span>{product.unit}</span>
                          {product.isImportDependent ? <span>· import dependent</span> : null}
                          <span>· {product.domesticConsumptionTrend ?? "UNKNOWN"}</span>
                        </div>
                      </td>
                      <td className="text-[11px] text-terminal-muted">{product.category}</td>
                      <td className="num text-right">{formatPctBpPlain(product.typicalMarginBp)}</td>
                      <td className="num text-right">{product.tradeFlows}</td>
                      <td className="num text-right">{product.opportunities}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {unmapped.length > 0 ? (
            <div className="mt-3 rounded border border-terminal-amber/20 bg-terminal-amber/[0.04] px-2.5 py-2">
              <div className="font-mono text-[9px] uppercase tracking-wider text-terminal-amber">
                Live HS codes without a product
              </div>
              <div className="mt-1 flex flex-wrap gap-1.5">
                {unmapped.map((hs) => (
                  <button
                    key={hs}
                    type="button"
                    className="chip border-terminal-line bg-terminal-bg text-terminal-muted hover:text-terminal-accent"
                    onClick={() => setForm((current) => ({ ...current, hsCode: hs }))}
                  >
                    {hs}
                  </button>
                ))}
              </div>
              <p className="mt-1 text-[9.5px] text-terminal-faint">
                Click a code to prefill the form. Add the official product title and your margin assumption.
              </p>
            </div>
          ) : null}
        </Panel>

        <Panel
          title="Import product master CSV"
          subtitle="Validated per row; HS-8 is aggregated to HS-6; bad rows are rejected."
          actions={<Badge tone="violet"><Upload size={9} /> local import</Badge>}
        >
          <textarea
            className="input min-h-[150px] resize-y text-[10.5px]"
            value={csv}
            onChange={(event) => setCsv(event.target.value)}
            placeholder={PRODUCT_CSV_TEMPLATE}
            spellCheck={false}
            aria-label="Product CSV"
          />
          <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
            <button type="button" className="btn-ghost" onClick={() => setCsv(PRODUCT_CSV_TEMPLATE)}>
              Insert template
            </button>
            <button
              type="button"
              className="btn-primary"
              disabled={importing || csv.trim().length < 10}
              onClick={importCsv}
            >
              {importing ? <Loader2 size={12} className="animate-spin" /> : <Upload size={12} />}
              {importing ? "Importing…" : "Import products"}
            </button>
          </div>
          {feedback ? (
            <div className="mt-2">
              <Notice tone={feedback.tone} title={feedback.title}>
                <ul className="space-y-0.5">
                  {feedback.lines.map((line, index) => (
                    <li key={index}>• {line}</li>
                  ))}
                </ul>
              </Notice>
            </div>
          ) : null}
        </Panel>
      </div>

      <div className="space-y-4 xl:col-span-5">
        <Panel
          title="Add / update product"
          subtitle="Margin is an assumption; every save writes a product evidence record."
          actions={<Badge tone="blue"><PackagePlus size={9} /> master data</Badge>}
        >
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="field-label" htmlFor="product-hs">HS code (6–8 digits)</label>
              <input
                id="product-hs"
                className="input"
                value={form.hsCode}
                onChange={(event) => setForm((c) => ({ ...c, hsCode: event.target.value.replace(/[^\d]/g, "").slice(0, 8) }))}
                placeholder="901839"
              />
            </div>
            <div>
              <label className="field-label" htmlFor="product-category">Category</label>
              <input
                id="product-category"
                className="input"
                value={form.category}
                onChange={(event) => setForm((c) => ({ ...c, category: event.target.value }))}
                placeholder="Medical devices"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="field-label" htmlFor="product-title">Product title</label>
              <input
                id="product-title"
                className="input"
                value={form.title}
                onChange={(event) => setForm((c) => ({ ...c, title: event.target.value }))}
                placeholder="Needles, catheters, cannulae & IV infusion equipment"
              />
            </div>
            <div>
              <label className="field-label" htmlFor="product-unit">Unit</label>
              <input
                id="product-unit"
                className="input"
                value={form.unit}
                onChange={(event) => setForm((c) => ({ ...c, unit: event.target.value }))}
                placeholder="unit"
              />
            </div>
            <div>
              <label className="field-label" htmlFor="product-margin">Typical margin %</label>
              <input
                id="product-margin"
                className="input"
                inputMode="decimal"
                value={form.margin}
                onChange={(event) => setForm((c) => ({ ...c, margin: event.target.value.replace(/[^\d.]/g, "") }))}
              />
            </div>
            <div>
              <label className="field-label" htmlFor="product-import">Import dependent</label>
              <select
                id="product-import"
                className="select"
                value={form.importDependent}
                onChange={(event) => setForm((c) => ({ ...c, importDependent: event.target.value }))}
              >
                <option value="yes">Yes</option>
                <option value="no">No</option>
              </select>
            </div>
            <div>
              <label className="field-label" htmlFor="product-trend">Consumption trend</label>
              <select
                id="product-trend"
                className="select"
                value={form.trend}
                onChange={(event) => setForm((c) => ({ ...c, trend: event.target.value }))}
              >
                {["UNKNOWN", "GROWING", "STABLE", "DECLINING"].map((trend) => (
                  <option key={trend}>{trend}</option>
                ))}
              </select>
            </div>
            <div className="sm:col-span-2">
              <label className="field-label" htmlFor="product-description">Description / notes</label>
              <textarea
                id="product-description"
                className="input min-h-[70px]"
                value={form.description}
                onChange={(event) => setForm((c) => ({ ...c, description: event.target.value }))}
                placeholder="HS 9018.39 — sterile cannulae, catheters, IV sets."
              />
            </div>
          </div>
          <button
            type="button"
            className="btn-primary mt-3 w-full"
            disabled={saving || form.hsCode.length < 6 || form.title.trim().length < 2 || form.category.trim().length < 2}
            onClick={saveProduct}
          >
            {saving ? <Loader2 size={12} className="animate-spin" /> : <Save size={12} />}
            {saving ? "Saving…" : "Save product"}
          </button>
          <div className="mt-2 flex items-center justify-between">
            <SourceTag type="MANUAL" />
            <Link href="/trade-intelligence" className="link inline-flex items-center gap-1 font-mono text-[9px]">
              trade data <ArrowRight size={9} />
            </Link>
          </div>
        </Panel>

        <Panel title="How this connects">
          <ul className="space-y-1.5 text-[10.5px] leading-relaxed text-terminal-muted">
            <li>• HS-6 is the join key between products, trade flows and deals.</li>
            <li>• Evaluator uses the product for margin context and evidence.</li>
            <li>• Trade Intelligence links live flows to the catalog.</li>
            <li>• Product evidence records preserve margin assumptions.</li>
          </ul>
        </Panel>
      </div>
    </div>
  );
}
