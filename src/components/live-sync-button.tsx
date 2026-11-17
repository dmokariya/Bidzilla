"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2, RefreshCw } from "lucide-react";

export function LiveSyncButton() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState(false);

  async function sync() {
    setBusy(true);
    setMessage(null);
    setError(false);
    try {
      const response = await fetch("/api/trade/sync", { method: "POST" });
      const payload = (await response.json()) as {
        error?: string;
        totalRows?: number;
        synced?: Array<{ hsCode: string; rows: number }>;
        errors?: string[];
      };
      if (!response.ok) throw new Error(payload.error ?? `Sync failed (HTTP ${response.status})`);
      const hs = payload.synced?.length ?? 0;
      setMessage(
        `${(payload.totalRows ?? 0).toLocaleString("en-IN")} rows · ${hs} HS code${hs === 1 ? "" : "s"}`,
      );
      if (payload.errors?.length) {
        setError(true);
        setMessage(payload.errors[0]);
      }
      router.refresh();
    } catch (err) {
      setError(true);
      setMessage(err instanceof Error ? err.message : "Sync failed");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex items-center gap-2">
      <button
        type="button"
        className="btn-secondary shrink-0"
        onClick={sync}
        disabled={busy}
        title="Fetch the official Comtrade preview for the configured HS watchlist. Takes 1–2 minutes."
      >
        {busy ? <Loader2 size={11} className="animate-spin" /> : <RefreshCw size={11} />}
        {busy ? "Syncing live data…" : "Sync live data"}
      </button>
      {message ? (
        <span
          className={`max-w-[220px] truncate font-mono text-[9px] ${error ? "text-terminal-danger" : "text-terminal-accent"}`}
          title={message}
        >
          {message}
        </span>
      ) : null}
    </div>
  );
}
