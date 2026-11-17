import type { LucideIcon } from "lucide-react";
import {
  AlertTriangle,
  CheckCircle2,
  Database,
  ExternalLink as ExternalLinkGlyph,
  FlaskConical,
  Info,
  MinusCircle,
} from "lucide-react";
import { cn } from "@/lib/format";
import { bandForScore } from "@/lib/math/engine";

/* -------------------------------------------------------------------------- */
/* Layout                                                                     */
/* -------------------------------------------------------------------------- */

export function PageHeader({
  kicker,
  title,
  description,
  actions,
}: {
  kicker: string;
  title: string;
  description?: React.ReactNode;
  actions?: React.ReactNode;
}) {
  return (
    <header className="mb-5 flex flex-col gap-3 border-b border-terminal-line pb-4 lg:flex-row lg:items-end lg:justify-between">
      <div className="min-w-0">
        <div className="mb-1 flex items-center gap-2 font-mono text-[10px] uppercase tracking-[0.2em] text-terminal-accent/80">
          <span className="h-px w-5 bg-terminal-accent/50" />
          {kicker}
        </div>
        <h1 className="text-xl font-semibold tracking-tight text-terminal-text lg:text-2xl">{title}</h1>
        {description ? (
          <p className="mt-1.5 max-w-3xl text-[12.5px] leading-relaxed text-terminal-muted">{description}</p>
        ) : null}
      </div>
      {actions ? <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div> : null}
    </header>
  );
}

export function Panel({
  title,
  subtitle,
  actions,
  children,
  className,
  bodyClassName,
  dense = false,
}: {
  title?: string;
  subtitle?: string;
  actions?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
  bodyClassName?: string;
  dense?: boolean;
}) {
  return (
    <section className={cn("panel overflow-hidden", className)}>
      {title || actions ? (
        <div className="panel-header">
          <div className="min-w-0">
            <h2 className="panel-title">{title}</h2>
            {subtitle ? <p className="mt-0.5 text-[11px] text-terminal-faint">{subtitle}</p> : null}
          </div>
          {actions ? <div className="flex shrink-0 items-center gap-2">{actions}</div> : null}
        </div>
      ) : null}
      <div className={cn(dense ? "" : "p-4", bodyClassName)}>{children}</div>
    </section>
  );
}

/* -------------------------------------------------------------------------- */
/* Badges & indicators                                                        */
/* -------------------------------------------------------------------------- */

type Tone = "accent" | "blue" | "amber" | "danger" | "violet" | "muted";

const TONE_CLASS: Record<Tone, string> = {
  accent: "border-terminal-accent/30 bg-terminal-accent/10 text-terminal-accent",
  blue: "border-terminal-blue/30 bg-terminal-blue/10 text-terminal-blue",
  amber: "border-terminal-amber/30 bg-terminal-amber/10 text-terminal-amber",
  danger: "border-terminal-danger/30 bg-terminal-danger/10 text-terminal-danger",
  violet: "border-terminal-violet/30 bg-terminal-violet/10 text-terminal-violet",
  muted: "border-terminal-line bg-terminal-raised text-terminal-muted",
};

export function Badge({
  children,
  tone = "muted",
  className,
}: {
  children: React.ReactNode;
  tone?: Tone;
  className?: string;
}) {
  return <span className={cn("chip", TONE_CLASS[tone], className)}>{children}</span>;
}

export function ScoreBadge({ score, label }: { score: number; label?: string }) {
  const band = bandForScore(score);
  const tone: Tone =
    band === "PRIORITY" ? "accent" : band === "STRONG" ? "blue" : band === "WATCH" ? "amber" : "danger";
  return (
    <span className={cn("chip tabular-nums", TONE_CLASS[tone])}>
      {label ? <span className="text-[9px] opacity-70">{label}</span> : null}
      {score.toString().padStart(2, "0")}
    </span>
  );
}

export function ScoreDial({ score, size = 64 }: { score: number; size?: number }) {
  const band = bandForScore(score);
  const color =
    band === "PRIORITY"
      ? "#25d3a4"
      : band === "STRONG"
        ? "#4aa8ff"
        : band === "WATCH"
          ? "#f2b544"
          : "#f2555a";
  const radius = (size - 8) / 2;
  const circumference = 2 * Math.PI * radius;
  const dash = (Math.max(0, Math.min(100, score)) / 100) * circumference;

  return (
    <div className="relative inline-flex shrink-0 items-center justify-center" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={radius} stroke="#1e2a38" strokeWidth={4} fill="none" />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          stroke={color}
          strokeWidth={4}
          fill="none"
          strokeDasharray={`${dash} ${circumference}`}
          strokeLinecap="round"
        />
      </svg>
      <span
        className="absolute font-mono font-semibold tabular-nums"
        style={{ color, fontSize: size / 3.4 }}
      >
        {score}
      </span>
    </div>
  );
}

const SOURCE_TONE: Record<string, { tone: Tone; label: string }> = {
  API_FEED: { tone: "blue", label: "API feed" },
  GOOGLE_PLACES: { tone: "blue", label: "Google Places" },
  GOOGLE_CSE: { tone: "violet", label: "Google CSE" },
  OPENSTREETMAP: { tone: "muted", label: "OpenStreetMap" },
  CPPP: { tone: "amber", label: "CPPP" },
  CSV_INGEST: { tone: "violet", label: "CSV ingest" },
  MANUAL: { tone: "muted", label: "Manual" },
  DERIVED_CALCULATION: { tone: "accent", label: "Derived calc" },
  TEST_FIXTURE: { tone: "amber", label: "[TEST_FIXTURE]" },
};

export function SourceTag({ type, className }: { type: string; className?: string }) {
  const meta = SOURCE_TONE[type] ?? { tone: "muted" as Tone, label: type };
  return (
    <span className={cn("chip", TONE_CLASS[meta.tone], className)}>
      {type === "TEST_FIXTURE" ? <FlaskConical size={9} /> : <Database size={9} />}
      {meta.label}
    </span>
  );
}

export function ConfidenceBadge({ level }: { level: string }) {
  const tone: Tone = level === "HIGH" ? "accent" : level === "MEDIUM" ? "blue" : "amber";
  return (
    <span className={cn("chip", TONE_CLASS[tone])}>
      {level === "HIGH" ? <CheckCircle2 size={9} /> : level === "LOW" ? <AlertTriangle size={9} /> : <Info size={9} />}
      {level}
    </span>
  );
}

export function DeadlineBadge({ days }: { days: number | null }) {
  if (days === null) return <Badge>no deadline</Badge>;
  if (days < 0) return <Badge tone="muted">closed</Badge>;
  if (days <= 3) return <Badge tone="danger">🔴 {days}d left</Badge>;
  if (days <= 7) return <Badge tone="amber">{days}d left</Badge>;
  return <Badge tone="blue">{days}d left</Badge>;
}

/* -------------------------------------------------------------------------- */
/* Stats & metrics                                                            */
/* -------------------------------------------------------------------------- */

export function StatTile({
  label,
  value,
  sub,
  icon: Icon,
  tone = "muted",
  href,
}: {
  label: string;
  value: React.ReactNode;
  sub?: React.ReactNode;
  icon?: LucideIcon;
  tone?: Tone;
  href?: string;
}) {
  const content = (
    <>
      <div className="flex items-start justify-between gap-2">
        <span className="font-mono text-[9.5px] uppercase tracking-[0.14em] text-terminal-faint">{label}</span>
        {Icon ? (
          <span className={cn("rounded border p-1", TONE_CLASS[tone])}>
            <Icon size={12} strokeWidth={1.8} />
          </span>
        ) : null}
      </div>
      <div className={cn("mt-2 font-mono text-[22px] font-semibold leading-none tabular-nums", tone === "accent" ? "text-terminal-accent" : "text-terminal-text")}>
        {value}
      </div>
      {sub ? <div className="mt-2 text-[10.5px] leading-snug text-terminal-muted">{sub}</div> : null}
    </>
  );

  if (href) {
    return (
      <a href={href} className="panel block p-3.5 transition hover:border-terminal-faint">
        {content}
      </a>
    );
  }
  return <div className="panel p-3.5">{content}</div>;
}

export function MetricRow({ label, value }: { label: React.ReactNode; value: React.ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-3 border-b border-terminal-lineSoft py-1.5 last:border-b-0">
      <span className="text-[11px] text-terminal-muted">{label}</span>
      <span className="num text-[12px] text-terminal-text">{value}</span>
    </div>
  );
}

export function FactorBar({ label, value, weight }: { label: string; value: number; weight: number }) {
  const pct = Math.max(0, Math.min(100, value));
  const tone = pct >= 70 ? "bg-terminal-accent" : pct >= 45 ? "bg-terminal-blue" : pct >= 25 ? "bg-terminal-amber" : "bg-terminal-danger";
  return (
    <div className="grid grid-cols-[84px_1fr_42px_38px] items-center gap-2 py-1">
      <span className="truncate font-mono text-[10px] uppercase tracking-wider text-terminal-faint">{label}</span>
      <div className="h-1.5 overflow-hidden rounded-full bg-terminal-line">
        <div className={cn("h-full rounded-full", tone)} style={{ width: `${pct}%` }} />
      </div>
      <span className="num text-right text-[10px] text-terminal-muted">{value}</span>
      <span className="num text-right text-[9px] text-terminal-faint">{weight}%</span>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Feedback                                                                   */
/* -------------------------------------------------------------------------- */

export function EmptyState({
  title,
  description,
  icon: Icon = MinusCircle,
  action,
}: {
  title: string;
  description?: React.ReactNode;
  icon?: LucideIcon;
  action?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col items-center justify-center gap-2 px-6 py-10 text-center">
      <span className="rounded-full border border-terminal-line bg-terminal-raised p-2.5 text-terminal-faint">
        <Icon size={18} strokeWidth={1.5} />
      </span>
      <h3 className="font-mono text-[12px] uppercase tracking-wider text-terminal-muted">{title}</h3>
      {description ? <p className="max-w-md text-[11.5px] leading-relaxed text-terminal-faint">{description}</p> : null}
      {action ? <div className="mt-2">{action}</div> : null}
    </div>
  );
}

export function Notice({
  tone = "amber",
  title,
  children,
}: {
  tone?: "amber" | "danger" | "blue" | "accent";
  title?: string;
  children: React.ReactNode;
}) {
  const toneClass: Record<string, string> = {
    amber: "border-terminal-amber/25 bg-terminal-amber/[0.06] text-terminal-amber",
    danger: "border-terminal-danger/25 bg-terminal-danger/[0.06] text-terminal-danger",
    blue: "border-terminal-blue/25 bg-terminal-blue/[0.06] text-terminal-blue",
    accent: "border-terminal-accent/25 bg-terminal-accent/[0.06] text-terminal-accent",
  };
  const Icon = tone === "danger" ? AlertTriangle : tone === "accent" ? CheckCircle2 : Info;
  return (
    <div className={cn("rounded border px-3 py-2.5 text-[11.5px] leading-relaxed", toneClass[tone])}>
      <div className="flex gap-2">
        <Icon size={14} className="mt-0.5 shrink-0" />
        <div>
          {title ? <div className="mb-0.5 font-mono text-[10px] font-semibold uppercase tracking-wider">{title}</div> : null}
          <div className="text-terminal-muted">{children}</div>
        </div>
      </div>
    </div>
  );
}

export function ExternalLink({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className="link inline-flex items-center gap-1 break-all"
    >
      {children}
      <ExternalLinkGlyph size={9} className="shrink-0 opacity-70" />
    </a>
  );
}

/* -------------------------------------------------------------------------- */
/* Misc                                                                       */
/* -------------------------------------------------------------------------- */

export function SectionLabel({ children, right }: { children: React.ReactNode; right?: React.ReactNode }) {
  return (
    <div className="mb-2 flex items-center justify-between gap-3">
      <span className="kicker">{children}</span>
      {right}
    </div>
  );
}

export function KeyValueGrid({ items }: { items: Array<{ label: string; value: React.ReactNode; mono?: boolean }> }) {
  return (
    <dl className="grid grid-cols-2 gap-x-4 gap-y-2.5">
      {items.map((item) => (
        <div key={item.label} className="min-w-0">
          <dt className="font-mono text-[9px] uppercase tracking-[0.12em] text-terminal-faint">{item.label}</dt>
          <dd className={cn("mt-0.5 truncate text-[12px] text-terminal-text", item.mono && "num")}>{item.value}</dd>
        </div>
      ))}
    </dl>
  );
}
