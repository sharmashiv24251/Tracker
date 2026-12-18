"use client";

import { CSSProperties, ReactNode } from "react";
import { ArrowRight, ArrowUpRight } from "lucide-react";
import { Space, useNav } from "@/lib/nav";
import { firstName, useIdentity } from "@/lib/identity";
import { SPACES } from "@/components/shell/SpaceSwitcher";
import { NotificationBell } from "@/components/shell/NotificationBell";
import { AccountSwitcher } from "@/components/shell/AccountSwitcher";
import { Wordmark } from "@/components/ui/Logo";

const tileBase =
  "group animate-fade-up relative isolate flex overflow-hidden rounded-3xl border border-border bg-surface text-left card-shadow transition-[border-color,background-color,transform] duration-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-background";

/**
 * Full-screen welcome portal shown on every fresh load: a big hello and a bento of spaces.
 * Software, Content and Whiteboard get the big tiles; Projects and Drive the small ones; the
 * goodweird wordmark sits in the grid as its own tile. Layout lives in `.bento` (globals.css).
 */
export function Portal() {
  const { me } = useIdentity();

  return (
    <div className="relative flex min-h-dvh flex-1 flex-col">
      <div className="mx-auto flex w-full max-w-[1400px] flex-1 flex-col px-4 pb-10 pt-4 sm:px-8 lg:pt-6">
        <div className="flex items-start gap-3">
          <h1
            className="animate-fade-up min-w-0 flex-1 pt-8 font-heading text-[40px] font-bold leading-[0.95] tracking-tight text-foreground [font-stretch:112%] sm:pt-10 sm:text-[60px] lg:pt-8 lg:text-[76px]"
          >
            Hey{me ? ` ${firstName(me.name)}` : ""},{" "}
            <span className="text-muted-strong">where to?</span>
          </h1>
          <div className="flex shrink-0 items-center gap-1 sm:gap-1.5">
            <NotificationBell />
            <AccountSwitcher />
          </div>
        </div>

        <div className="bento mt-8 flex-1 sm:mt-10 lg:mt-12 lg:flex-none">
          <BrandTile />
          {SPACES.map(({ id }, i) => (
            <SpaceTile key={id} id={id} delay={80 + i * 50} />
          ))}
        </div>
      </div>
    </div>
  );
}

function BrandTile() {
  return (
    <div
      className={`${tileBase} flex-col justify-between gap-6 bg-[radial-gradient(120%_140%_at_100%_0%,rgba(43,59,255,0.22),transparent_55%)] p-5 sm:p-7`}
      style={{ gridArea: "brand", animationDelay: "40ms" }}
    >
      <div className="flex items-start justify-between gap-4">
        <span className="font-mono text-[11px] font-medium uppercase tracking-[0.16em] text-muted">
          the studio · hq
        </span>
        <a
          href="https://www.goodnweird.com"
          target="_blank"
          rel="noreferrer noopener"
          className="inline-flex items-center gap-1 rounded-full border border-border bg-background/40 px-2.5 py-1 font-mono text-[11px] text-muted-strong backdrop-blur-sm transition-colors hover:border-border-strong hover:text-foreground"
        >
          goodnweird.com
          <ArrowUpRight size={12} />
        </a>
      </div>
      <div className="flex flex-wrap items-end justify-between gap-x-8 gap-y-3">
        <div className="flex items-end gap-2 text-foreground">
          <Wordmark className="h-14 sm:h-20 lg:h-[clamp(64px,9dvh,104px)]" title="goodweird" />
          <span className="mb-[7px] font-mono text-[13px] font-medium leading-none text-muted sm:mb-[10px] sm:text-[15px]">
            hq
          </span>
        </div>
        <p className="max-w-[17rem] text-[13px] leading-relaxed text-muted">
          Tasteful websites &amp; apps, with distinct, beautiful design, in a world of AI slop.
        </p>
      </div>
    </div>
  );
}

const BIG: Space[] = ["coding", "content", "whiteboard"];

function SpaceTile({ id, delay }: { id: Space; delay: number }) {
  const { go } = useNav();
  const space = SPACES.find((s) => s.id === id)!;
  const { label, subline, Icon } = space;
  const big = BIG.includes(id);
  const style: CSSProperties = { gridArea: id === "coding" ? "software" : id, animationDelay: `${delay}ms` };

  return (
    <button
      type="button"
      onClick={() => go({ space: id })}
      style={style}
      className={`${tileBase} flex-col justify-between hover:-translate-y-0.5 hover:border-border-strong hover:bg-surface-raised active:translate-y-0 ${
        big ? "p-5 sm:p-7" : "p-5 sm:p-6"
      }`}
    >
      {big && <Decoration id={id} />}

      <div className="relative z-10 flex w-full items-start justify-between">
        <div
          className={`flex items-center justify-center rounded-xl bg-accent-soft text-accent transition-[background-color,color,transform] duration-300 group-hover:-rotate-6 group-hover:bg-brand group-hover:text-white group-focus-visible:bg-brand group-focus-visible:text-white motion-reduce:group-hover:rotate-0 ${
            big ? "size-12" : "size-10"
          }`}
        >
          <Icon size={big ? 22 : 18} />
        </div>
        <ArrowRight
          size={18}
          className="-translate-x-1 text-muted opacity-0 transition-all duration-300 group-hover:translate-x-0 group-hover:opacity-100 group-focus-visible:translate-x-0 group-focus-visible:opacity-100"
        />
      </div>

      <div className="relative z-10 mt-8">
        <div
          className={`font-heading font-bold tracking-tight text-foreground [font-stretch:110%] ${
            big ? "text-[26px] sm:text-[34px] lg:text-[40px]" : "text-[19px] sm:text-[22px]"
          }`}
        >
          {label}
        </div>
        <div className={`mt-1 text-muted ${big ? "max-w-[22rem] text-[14px]" : "text-[13px]"}`}>{subline}</div>
      </div>
    </button>
  );
}

/** A quiet sketch of what's inside each big space, drawn with plain shapes. */
function Decoration({ id }: { id: Space }) {
  const wrap = (children: ReactNode, className: string) => (
    <div
      aria-hidden
      className={`pointer-events-none absolute transition-transform duration-500 ease-out motion-reduce:transition-none ${className}`}
    >
      {children}
    </div>
  );

  if (id === "coding") {
    // A tiny board: three columns of cards.
    const cols = [
      { dot: "bg-status-todo", cards: [70, 45, 60] },
      { dot: "bg-status-progress", cards: [55, 80] },
      { dot: "bg-status-done", cards: [65, 40, 75, 50] },
    ];
    return wrap(
      <div className="flex gap-3 opacity-60 transition-opacity duration-300 group-hover:opacity-90">
        {cols.map((c, i) => (
          <div key={i} className="flex w-[clamp(84px,9vw,128px)] flex-col gap-2 rounded-2xl bg-background/70 p-2.5">
            <span className={`mb-0.5 size-2 rounded-full ${c.dot}`} />
            {c.cards.map((w, j) => (
              <div key={j} className="rounded-lg border border-border bg-surface-raised p-2">
                <div className="h-1.5 rounded-full bg-border-strong" style={{ width: `${w}%` }} />
                <div className="mt-1.5 h-1.5 w-1/3 rounded-full bg-border" />
              </div>
            ))}
          </div>
        ))}
      </div>,
      "-bottom-6 -right-4 rotate-[-4deg] group-hover:-translate-y-2 group-hover:rotate-[-2deg] max-md:hidden",
    );
  }

  if (id === "content") {
    // A fanned stack of reference cards.
    const cards = [
      { rot: "-12deg", x: 0, bg: "linear-gradient(135deg,#2b3bff,#7d89ff)" },
      { rot: "-2deg", x: 70, bg: "linear-gradient(135deg,#e4a341,#e5484d)" },
      { rot: "9deg", x: 140, bg: "linear-gradient(135deg,#3ecf94,#0891b2)" },
    ];
    return wrap(
      <div className="relative h-[150px] w-[260px]">
        {cards.map((c, i) => (
          <div
            key={i}
            className="absolute top-0 h-[130px] w-[100px] rounded-xl border border-white/10 p-1.5 opacity-55 shadow-xl shadow-black/40 transition-[transform,opacity] duration-500 group-hover:opacity-85"
            style={{ left: c.x, transform: `rotate(${c.rot})`, background: "var(--surface-raised)" }}
          >
            <div className="h-[78px] rounded-lg" style={{ background: c.bg }} />
            <div className="mt-2 h-1.5 w-3/4 rounded-full bg-border-strong" />
            <div className="mt-1.5 h-1.5 w-1/2 rounded-full bg-border" />
          </div>
        ))}
      </div>,
      "right-6 top-1/2 -translate-y-1/2 group-hover:-translate-x-2 max-lg:hidden",
    );
  }

  // Whiteboard: sticky notes and a scribble.
  const notes = [
    { rot: "-6deg", x: 0, y: 18, bg: "#F6C945" },
    { rot: "5deg", x: 92, y: 0, bg: "#7d89ff" },
    { rot: "-2deg", x: 176, y: 26, bg: "#3ecf94" },
  ];
  return wrap(
    <div className="relative h-[140px] w-[280px]">
      <svg viewBox="0 0 280 140" className="absolute inset-0 h-full w-full overflow-visible" fill="none">
        <path
          d="M10 120 C 60 60, 90 150, 140 95 S 230 40, 270 110"
          stroke="var(--accent)"
          strokeWidth="3"
          strokeLinecap="round"
          className="opacity-50"
        />
      </svg>
      {notes.map((n, i) => (
        <div
          key={i}
          className="absolute size-[84px] rounded-md p-2 opacity-55 shadow-lg shadow-black/40 transition-[transform,opacity] duration-500 group-hover:opacity-85"
          style={{ left: n.x, top: n.y, transform: `rotate(${n.rot})`, background: n.bg }}
        >
          <div className="h-1.5 w-3/4 rounded-full bg-black/25" />
          <div className="mt-1.5 h-1.5 w-1/2 rounded-full bg-black/20" />
        </div>
      ))}
    </div>,
    "right-6 top-1/2 -translate-y-1/2 group-hover:-translate-y-[55%] group-hover:rotate-1 max-lg:hidden",
  );
}
