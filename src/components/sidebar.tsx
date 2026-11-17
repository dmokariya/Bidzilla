"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Activity,
  Boxes,
  Building2,
  Calculator,
  Crosshair,
  FileSearch2,
  Gauge,
  Globe2,
  KanbanSquare,
  MapPin,
  PackageSearch,
  Radar,
  ShieldCheck,
  Terminal,
} from "lucide-react";
import { cn } from "@/lib/format";

const NAV_SECTIONS = [
  {
    label: "Command",
    items: [{ href: "/", label: "Dashboard", icon: Gauge, code: "E" }],
  },
  {
    label: "Deal engine",
    items: [
      { href: "/evaluator", label: "Deal Evaluator", icon: Calculator, code: "M1" },
      { href: "/product-master", label: "Product Master", icon: PackageSearch, code: "M2" },
      { href: "/pipeline", label: "Pipeline", icon: KanbanSquare, code: "E" },
    ],
  },
  {
    label: "Intelligence",
    items: [
      { href: "/tender-hunter", label: "Tender Hunter", icon: FileSearch2, code: "B" },
      { href: "/gujarat-tenders", label: "Gujarat Desk", icon: MapPin, code: "B2" },
      { href: "/trade-intelligence", label: "Trade Intelligence", icon: Globe2, code: "C" },
      { href: "/buyer-discovery", label: "Buyer Discovery", icon: Crosshair, code: "A" },
      { href: "/company-intelligence", label: "Company Intelligence", icon: Building2, code: "D" },
    ],
  },
] as const;

export function Sidebar() {
  const pathname = usePathname();

  return (
    <aside className="z-20 flex shrink-0 flex-col border-b border-terminal-line bg-terminal-panel/80 backdrop-blur md:sticky md:top-0 md:h-screen md:w-[236px] md:border-b-0 md:border-r">
      <div className="flex items-center justify-between gap-2 px-4 py-4 md:block">
        <Link href="/" className="group flex items-center gap-2.5">
          <span className="flex h-9 w-9 items-center justify-center rounded border border-terminal-accent/30 bg-terminal-accent/10 text-terminal-accent">
            <Terminal size={18} strokeWidth={2} />
          </span>
          <span>
            <span className="block font-mono text-[15px] font-bold tracking-[0.16em] text-terminal-text">
              BIDZILLA
            </span>
            <span className="block font-mono text-[9px] uppercase tracking-[0.18em] text-terminal-faint">
              commercial intel
            </span>
          </span>
        </Link>
        <span className="flex items-center gap-1.5 font-mono text-[9px] uppercase tracking-wider text-terminal-accent md:hidden">
          <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-terminal-accent" />
          live
        </span>
      </div>

      <div className="hidden px-4 pb-3 md:block">
        <div className="flex items-center justify-between rounded border border-terminal-line bg-terminal-bg px-2 py-1.5 font-mono text-[9px] uppercase tracking-wider text-terminal-faint">
          <span className="flex items-center gap-1.5">
            <Activity size={10} className="text-terminal-accent" />
            local node
          </span>
          <span className="text-terminal-muted">:4444</span>
        </div>
      </div>

      <nav className="flex gap-1 overflow-x-auto border-t border-terminal-line p-2 md:flex-1 md:flex-col md:gap-4 md:overflow-visible md:border-t-0 md:px-3 md:py-2">
        {NAV_SECTIONS.map((section) => (
          <div key={section.label} className="flex shrink-0 flex-col gap-1 md:block">
            <div className="hidden px-2 pb-1 font-mono text-[9px] uppercase tracking-[0.16em] text-terminal-faint md:block">
              {section.label}
            </div>
            <div className="flex gap-1 md:flex-col">
              {section.items.map((item) => {
                const active =
                  item.href === "/" ? pathname === "/" : pathname.startsWith(item.href);
                const Icon = item.icon;
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    className={cn(
                      "group flex shrink-0 items-center gap-2 rounded px-2 py-2 font-mono text-[11px] tracking-wide transition md:justify-between",
                      active
                        ? "bg-terminal-accent/10 text-terminal-accent"
                        : "text-terminal-muted hover:bg-terminal-raised hover:text-terminal-text",
                    )}
                  >
                    <span className="flex items-center gap-2 whitespace-nowrap">
                      <Icon size={14} strokeWidth={1.8} />
                      {item.label}
                    </span>
                    <span
                      className={cn(
                        "hidden text-[9px] tracking-widest md:inline",
                        active ? "text-terminal-accent/60" : "text-terminal-faint/60",
                      )}
                    >
                      {item.code}
                    </span>
                  </Link>
                );
              })}
            </div>
          </div>
        ))}
      </nav>

      <div className="hidden space-y-2 border-t border-terminal-line px-4 py-3 md:block">
        <div className="flex items-center gap-2 font-mono text-[9px] uppercase tracking-wider text-terminal-faint">
          <ShieldCheck size={11} className="text-terminal-accent" />
          deterministic core
        </div>
        <div className="space-y-1 font-mono text-[9px] leading-relaxed text-terminal-faint/80">
          <div className="flex items-center justify-between">
            <span className="flex items-center gap-1.5">
              <Boxes size={10} /> store
            </span>
            <span className="text-terminal-muted">sqlite</span>
          </div>
          <div className="flex items-center justify-between">
            <span className="flex items-center gap-1.5">
              <Radar size={10} /> feeds
            </span>
            <span className="text-terminal-amber">config-gated</span>
          </div>
          <div className="flex items-center justify-between">
            <span>math</span>
            <span className="text-terminal-accent">integer·paise</span>
          </div>
        </div>
      </div>
    </aside>
  );
}
