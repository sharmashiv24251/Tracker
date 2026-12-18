"use client";

import { useCallback, useMemo, useRef, useState } from "react";
import { useQuery } from "convex/react";
import { Compass, Plus } from "lucide-react";
import { api } from "@/convex/_generated/api";
import { Id } from "@/convex/_generated/dataModel";
import { useNav } from "@/lib/nav";
import { Button } from "@/components/ui/Button";
import { CopyButton } from "@/components/content/recipes/CopyButton";
import { ProjectDoc } from "./ProjectDoc";
import { ProjectForm, ProjectFormMode } from "./ProjectForm";
import { ProjectPage, projectToMarkdown, statusMeta, withPageDefaults } from "./shared";

/**
 * Projects: one page per thing we're working on, so anyone (or any agent) can learn what it
 * is, where it lives and how it works. A rail of projects on the left, the open page on the
 * right; on phones the rail becomes a row of chips.
 */
export function ProjectsSpace() {
  const raw = useQuery(api.projects.listPages);
  const pages = useMemo(() => raw?.map(withPageDefaults), [raw]);
  const { projectPageId, go } = useNav();
  const [form, setForm] = useState<{ key: number; mode: ProjectFormMode } | null>(null);
  const formKey = useRef(0);

  const openForm = useCallback((mode: ProjectFormMode) => {
    formKey.current += 1;
    setForm({ key: formKey.current, mode });
  }, []);

  const loading = pages === undefined;
  const open = pages?.find((p) => p._id === projectPageId) ?? pages?.[0];
  const select = (id: Id<"projects">) => go({ projectPageId: id });

  return (
    <div className="flex flex-1 flex-col md:min-h-0 md:flex-row">
      {/* Rail (desktop) */}
      <aside className="hidden w-64 shrink-0 flex-col border-r border-border md:flex lg:w-72">
        <div className="flex items-center justify-between gap-2 px-4 pb-2 pt-4">
          <h2 className="font-mono text-[10.5px] font-medium uppercase tracking-[0.14em] text-muted">
            Projects
            {pages && <span className="ml-1.5 tabular-nums text-muted-strong">{pages.length}</span>}
          </h2>
          {pages && pages.length > 0 && (
            <CopyButton
              text={pages.map(projectToMarkdown).join("\n\n---\n\n")}
              label="Copy all"
              className="h-7 rounded-md px-2 text-[11.5px] font-medium text-muted hover:bg-surface-hover hover:text-foreground"
            />
          )}
        </div>
        <nav className="flex-1 space-y-1 overflow-y-auto px-2 pb-3" aria-label="Projects">
          {loading
            ? [0, 1, 2].map((i) => (
                <div key={i} className="h-[60px] animate-pulse rounded-xl bg-surface" style={{ opacity: 1 - i * 0.25 }} />
              ))
            : pages.map((p) => (
                <RailItem key={p._id} page={p} active={p._id === open?._id} onSelect={select} />
              ))}
        </nav>
        <div className="border-t border-border p-3">
          <Button variant="ghost" size="sm" className="w-full justify-start" onClick={() => openForm({ kind: "new" })}>
            <Plus size={14} />
            Add a project
          </Button>
        </div>
      </aside>

      {/* Chips (phones) */}
      <div className="flex items-center gap-1.5 overflow-x-auto px-4 pt-3 no-scrollbar md:hidden">
        {pages?.map((p) => {
          const active = p._id === open?._id;
          return (
            <button
              key={p._id}
              type="button"
              onClick={() => select(p._id)}
              className={`inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full border px-3 text-[13px] font-medium transition-colors ${
                active
                  ? "border-accent/40 bg-accent-soft text-accent"
                  : "border-border bg-surface text-muted-strong hover:text-foreground"
              }`}
            >
              <span className="size-2 rounded-full" style={{ background: p.color }} />
              {p.name}
            </button>
          );
        })}
        <button
          type="button"
          onClick={() => openForm({ kind: "new" })}
          aria-label="Add a project"
          className="inline-flex size-8 shrink-0 items-center justify-center rounded-full border border-dashed border-border-strong text-muted hover:text-foreground"
        >
          <Plus size={14} />
        </button>
      </div>

      <main className="flex min-w-0 flex-1 flex-col md:min-h-0 md:overflow-y-auto">
        {loading ? (
          <div className="mx-auto w-full max-w-5xl space-y-3 px-4 pt-8 sm:px-8" aria-busy="true">
            <div className="h-4 w-32 animate-pulse rounded bg-surface" />
            <div className="h-9 w-64 animate-pulse rounded bg-surface" />
            <div className="h-4 w-full max-w-lg animate-pulse rounded bg-surface" />
          </div>
        ) : open ? (
          <ProjectDoc
            key={open._id}
            page={open}
            isFirst={open._id === pages[0]?._id}
            isLast={open._id === pages[pages.length - 1]?._id}
            onEdit={(page) => openForm({ kind: "edit", page })}
          />
        ) : (
          <EmptyState onAdd={() => openForm({ kind: "new" })} />
        )}
      </main>

      {form && (
        <ProjectForm
          key={form.key}
          mode={form.mode}
          onClose={() => setForm(null)}
          onSaved={(id) => {
            setForm(null);
            select(id);
          }}
        />
      )}
    </div>
  );
}

function RailItem({
  page,
  active,
  onSelect,
}: {
  page: ProjectPage;
  active: boolean;
  onSelect: (id: Id<"projects">) => void;
}) {
  const status = statusMeta(page.status);
  return (
    <button
      type="button"
      onClick={() => onSelect(page._id)}
      aria-current={active ? "page" : undefined}
      className={`group flex w-full items-start gap-3 rounded-xl px-3 py-2.5 text-left transition-colors ${
        active ? "bg-surface-raised ring-1 ring-border-strong" : "hover:bg-surface"
      }`}
    >
      <span
        className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-lg font-heading text-[14px] font-bold text-white"
        style={{ background: page.color }}
        aria-hidden
      >
        {page.name.trim().charAt(0).toUpperCase()}
      </span>
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-1.5">
          <span className="truncate text-[13.5px] font-semibold text-foreground">{page.name}</span>
          <span className={`size-1.5 shrink-0 rounded-full ${status.dot}`} title={status.label} />
        </span>
        <span className="mt-0.5 block truncate text-[12px] text-muted">
          {page.tagline ?? page.kind ?? status.label}
        </span>
      </span>
    </button>
  );
}

function EmptyState({ onAdd }: { onAdd: () => void }) {
  return (
    <div className="flex flex-1 items-center justify-center p-6">
      <button
        type="button"
        onClick={onAdd}
        className="group flex w-full max-w-xl flex-col items-center gap-4 rounded-2xl border-2 border-dashed border-border-strong px-6 py-14 text-center transition-colors hover:border-accent/50 hover:bg-surface/60"
      >
        <span className="flex size-12 items-center justify-center rounded-full border border-border bg-surface text-accent transition-transform duration-200 group-hover:-translate-y-0.5">
          <Compass size={22} />
        </span>
        <div className="space-y-1.5">
          <div className="font-heading text-[18px] font-bold text-foreground [font-stretch:105%]">
            No projects yet
          </div>
          <p className="mx-auto max-w-sm text-[13px] leading-relaxed text-muted">
            Write down what we&apos;re building, where it lives and how it works, so anyone can
            pick it up.
          </p>
        </div>
      </button>
    </div>
  );
}
