"use client";

import { ReactNode, useRef, useState } from "react";
import { useMutation } from "convex/react";
import { AlertCircle, ArrowDown, ArrowUp, Loader2, Plus, X } from "lucide-react";
import { api } from "@/convex/_generated/api";
import { Id } from "@/convex/_generated/dataModel";
import { Button } from "@/components/ui/Button";
import { useIdentity } from "@/lib/identity";
import { ModalShell } from "@/components/content/references/ModalShell";
import { ProjectPage, ProjectStatus, STATUSES } from "./shared";

export type ProjectFormMode = { kind: "new" } | { kind: "edit"; page: ProjectPage };

const PALETTE = ["#5c6ce0", "#e5484d", "#1a9e6f", "#c8760a", "#0891b2", "#a855f7", "#d6409f", "#65a30d"];

const inputClass =
  "w-full rounded-lg border border-border bg-surface px-3 py-2 text-[13px] text-foreground outline-none transition-[border-color,box-shadow] placeholder:text-muted focus:border-accent/60 focus:ring-2 focus:ring-accent/20";

function autoGrow(el: HTMLTextAreaElement | null) {
  if (!el) return;
  el.style.height = "auto";
  el.style.height = `${el.scrollHeight + 2}px`;
}

function TextArea({
  value,
  onChange,
  className = "",
  ...props
}: Omit<React.TextareaHTMLAttributes<HTMLTextAreaElement>, "onChange" | "value"> & {
  value: string;
  onChange: (v: string) => void;
}) {
  return (
    <textarea
      ref={autoGrow}
      value={value}
      onChange={(e) => {
        onChange(e.target.value);
        autoGrow(e.target);
      }}
      className={`${inputClass} resize-none leading-relaxed ${className}`}
      {...props}
    />
  );
}

function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <div className="space-y-1.5">
      <div className="flex items-baseline gap-2">
        <span className="text-[12.5px] font-medium text-foreground">{label}</span>
        {hint && <span className="min-w-0 truncate text-[12px] text-muted">{hint}</span>}
      </div>
      {children}
    </div>
  );
}

function Group({ n, title, hint, children }: { n: number; title: string; hint?: string; children: ReactNode }) {
  return (
    <section className="space-y-4">
      <div className="flex items-center gap-2.5">
        <span className="flex size-6 items-center justify-center rounded-full bg-accent-soft font-mono text-[11px] font-semibold text-accent">
          {n}
        </span>
        <h3 className="font-heading text-[15px] font-bold text-foreground [font-stretch:105%]">{title}</h3>
        {hint && <span className="hidden min-w-0 truncate text-[12px] text-muted sm:inline">{hint}</span>}
      </div>
      <div className="space-y-4 sm:pl-[34px]">{children}</div>
    </section>
  );
}

const smallIcon =
  "inline-flex size-9 shrink-0 items-center justify-center rounded-lg text-muted transition-colors hover:bg-surface-hover hover:text-foreground disabled:opacity-30 disabled:pointer-events-none";

/** An editable list of rows with add / remove / reorder. */
function Rows<T>({
  items,
  onChange,
  blank,
  addLabel,
  render,
}: {
  items: T[];
  onChange: (next: T[]) => void;
  blank: T;
  addLabel: string;
  render: (item: T, set: (patch: Partial<T>) => void, i: number) => ReactNode;
}) {
  const swap = (i: number, j: number) => {
    const next = [...items];
    [next[i], next[j]] = [next[j], next[i]];
    onChange(next);
  };
  return (
    <div className="space-y-2">
      {items.map((item, i) => (
        <div key={i} className="flex items-start gap-1.5">
          <div className="min-w-0 flex-1">
            {render(item, (patch) => onChange(items.map((it, j) => (j === i ? { ...it, ...patch } : it))), i)}
          </div>
          {items.length > 1 && (
            <div className="flex shrink-0 flex-col">
              <button type="button" className={`${smallIcon} size-[18px]`} disabled={i === 0} onClick={() => swap(i, i - 1)} aria-label="Move up">
                <ArrowUp size={11} />
              </button>
              <button
                type="button"
                className={`${smallIcon} size-[18px]`}
                disabled={i === items.length - 1}
                onClick={() => swap(i, i + 1)}
                aria-label="Move down"
              >
                <ArrowDown size={11} />
              </button>
            </div>
          )}
          <button
            type="button"
            className={smallIcon}
            onClick={() => onChange(items.filter((_, j) => j !== i))}
            aria-label="Remove"
            title="Remove"
          >
            <X size={14} />
          </button>
        </div>
      ))}
      <button
        type="button"
        onClick={() => onChange([...items, { ...blank }])}
        className="inline-flex h-8 items-center gap-1.5 rounded-lg px-2 text-[12.5px] font-medium text-muted-strong transition-colors hover:bg-surface-hover hover:text-foreground"
      >
        <Plus size={13} />
        {addLabel}
      </button>
    </div>
  );
}

type Link = { label: string; url: string };
type Fact = { label: string; value: string };
type Service = { name: string; use: string };
type Work = { name: string; what: string; url: string; status: string };
type SectionRow = { title: string; body: string };

/** Add or edit a project page. */
export function ProjectForm({
  mode,
  onClose,
  onSaved,
}: {
  mode: ProjectFormMode;
  onClose: () => void;
  onSaved: (id: Id<"projects">) => void;
}) {
  const create = useMutation(api.projects.createPage);
  const update = useMutation(api.projects.updatePage);
  const { me } = useIdentity();
  const p = mode.kind === "edit" ? mode.page : null;

  const [name, setName] = useState(p?.name ?? "");
  const [kind, setKind] = useState(p?.kind ?? "");
  const [status, setStatus] = useState<ProjectStatus>(p?.status ?? "active");
  const [color, setColor] = useState(p?.color ?? "");
  const [tagline, setTagline] = useState(p?.tagline ?? "");
  const [summary, setSummary] = useState(p?.summary ?? "");
  const [links, setLinks] = useState<Link[]>(p?.links.map((l) => ({ ...l })) ?? [{ label: "", url: "" }]);
  const [facts, setFacts] = useState<Fact[]>(p?.facts.map((f) => ({ ...f })) ?? []);
  const [stack, setStack] = useState(p?.stack.join(", ") ?? "");
  const [services, setServices] = useState<Service[]>(
    p?.services.map((s) => ({ name: s.name, use: s.use ?? "" })) ?? [],
  );
  const [work, setWork] = useState<Work[]>(
    p?.work.map((w) => ({ name: w.name, what: w.what ?? "", url: w.url ?? "", status: w.status ?? "" })) ?? [],
  );
  const [sections, setSections] = useState<SectionRow[]>(
    p?.sections.map((s) => ({ ...s })) ?? [{ title: "How it works", body: "" }],
  );
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const dirty = useRef(false);

  const touch = <T,>(set: (v: T) => void) => (v: T) => {
    dirty.current = true;
    set(v);
  };

  const canSave = name.trim().length > 0 && !saving;

  const save = async () => {
    if (!canSave) {
      if (!name.trim()) setError("Give the project a name");
      return;
    }
    setSaving(true);
    setError(null);
    const payload = {
      name,
      kind: kind || undefined,
      status,
      color: color || undefined,
      tagline: tagline || undefined,
      summary: summary || undefined,
      links,
      facts,
      stack: stack.split(/[,\n]/),
      services: services.map((s) => ({ name: s.name, use: s.use || undefined })),
      work: work.map((w) => ({
        name: w.name,
        what: w.what || undefined,
        url: w.url || undefined,
        status: w.status || undefined,
      })),
      sections,
      byId: me?._id,
    };
    try {
      if (mode.kind === "edit") {
        await update({ id: mode.page._id, ...payload });
        onSaved(mode.page._id);
      } else {
        onSaved(await create(payload));
      }
    } catch (err) {
      setError(
        err instanceof Error ? err.message.replace(/^.*Uncaught Error: /, "").split("\n")[0] : "Couldn't save",
      );
      setSaving(false);
    }
  };

  const requestClose = () => {
    if (dirty.current && !saving) setConfirmDiscard(true);
    else onClose();
  };

  const heading = mode.kind === "edit" ? `Edit ${mode.page.name}` : "New project";

  return (
    <ModalShell
      onClose={requestClose}
      label={heading}
      panelClassName="max-w-3xl max-h-[calc(100dvh-1rem)] md:max-h-[min(92dvh,960px)]"
      escBlursFields
      escDisabled={confirmDiscard}
    >
      <div className="flex shrink-0 items-center gap-2 border-b border-border px-5 py-3.5">
        <h2 className="min-w-0 flex-1 truncate font-heading text-[16px] font-bold text-foreground [font-stretch:105%]">
          {heading}
        </h2>
        <button
          type="button"
          onClick={requestClose}
          aria-label="Close"
          className="inline-flex size-8 items-center justify-center rounded-lg text-muted transition-colors hover:bg-surface-hover hover:text-foreground"
        >
          <X size={16} />
        </button>
      </div>

      <div className="min-h-0 flex-1 space-y-8 overflow-y-auto px-5 py-6">
        <Group n={1} title="What it is">
          <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_200px]">
            <Field label="Name">
              <input
                autoFocus={mode.kind === "new"}
                value={name}
                onChange={(e) => touch(setName)(e.target.value)}
                placeholder="No Stress Agents"
                maxLength={120}
                className={inputClass}
              />
            </Field>
            <Field label="Kind" hint="Product, studio…">
              <input
                value={kind}
                onChange={(e) => touch(setKind)(e.target.value)}
                placeholder="Product"
                maxLength={60}
                className={inputClass}
              />
            </Field>
          </div>
          <Field label="One line" hint="What it is, in a sentence">
            <input
              value={tagline}
              onChange={(e) => touch(setTagline)(e.target.value)}
              placeholder="Outreach on autopilot: researched leads, personal emails, sent from your inbox."
              maxLength={200}
              className={inputClass}
            />
          </Field>
          <Field label="Summary" hint="A short paragraph for someone new">
            <TextArea rows={3} value={summary} onChange={touch(setSummary)} />
          </Field>
          <div className="flex flex-wrap items-end gap-6">
            <Field label="Status">
              <div className="inline-flex items-center gap-0.5 rounded-lg border border-border bg-surface p-0.5">
                {STATUSES.map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => touch(setStatus)(s.id)}
                    aria-pressed={status === s.id}
                    className={`inline-flex h-7 items-center gap-1.5 rounded-md px-2.5 text-[12.5px] font-medium transition-colors ${
                      status === s.id ? "bg-accent-soft text-accent" : "text-muted-strong hover:text-foreground"
                    }`}
                  >
                    <span className={`size-1.5 rounded-full ${s.dot}`} />
                    {s.label}
                  </button>
                ))}
              </div>
            </Field>
            <Field label="Color">
              <div className="flex items-center gap-1.5">
                {PALETTE.map((c) => (
                  <button
                    key={c}
                    type="button"
                    onClick={() => touch(setColor)(c)}
                    aria-label={`Color ${c}`}
                    aria-pressed={color === c}
                    className={`size-6 rounded-full transition-transform hover:scale-110 ${
                      color === c ? "ring-2 ring-foreground ring-offset-2 ring-offset-surface-raised" : ""
                    }`}
                    style={{ background: c }}
                  />
                ))}
              </div>
            </Field>
          </div>
        </Group>

        <Group n={2} title="Where it lives" hint="Website, repos, dashboards">
          <Rows
            items={links}
            onChange={touch(setLinks)}
            blank={{ label: "", url: "" }}
            addLabel="Add link"
            render={(l, set) => (
              <div className="grid gap-1.5 sm:grid-cols-[180px_minmax(0,1fr)]">
                <input value={l.label} onChange={(e) => set({ label: e.target.value })} placeholder="Website" className={inputClass} />
                <input value={l.url} onChange={(e) => set({ url: e.target.value })} placeholder="https://…" className={inputClass} />
              </div>
            )}
          />
        </Group>

        <Group n={3} title="At a glance" hint="Quick facts: owner, where it runs, who uses it">
          <Rows
            items={facts}
            onChange={touch(setFacts)}
            blank={{ label: "", value: "" }}
            addLabel="Add fact"
            render={(f, set) => (
              <div className="grid gap-1.5 sm:grid-cols-[180px_minmax(0,1fr)]">
                <input value={f.label} onChange={(e) => set({ label: e.target.value })} placeholder="Owner" className={inputClass} />
                <input value={f.value} onChange={(e) => set({ value: e.target.value })} placeholder="Saransh" className={inputClass} />
              </div>
            )}
          />
        </Group>

        <Group n={4} title="The work under it" hint="Client sites, sub-products…">
          <Rows
            items={work}
            onChange={touch(setWork)}
            blank={{ name: "", what: "", url: "", status: "" }}
            addLabel="Add work"
            render={(w, set) => (
              <div className="space-y-1.5 rounded-xl border border-border p-2">
                <div className="grid gap-1.5 sm:grid-cols-[minmax(0,1fr)_140px]">
                  <input value={w.name} onChange={(e) => set({ name: e.target.value })} placeholder="Name" className={inputClass} />
                  <input value={w.status} onChange={(e) => set({ status: e.target.value })} placeholder="Live, building…" className={inputClass} />
                </div>
                <input value={w.url} onChange={(e) => set({ url: e.target.value })} placeholder="https://…" className={inputClass} />
                <TextArea rows={1} value={w.what} onChange={(v) => set({ what: v })} placeholder="What it is" />
              </div>
            )}
          />
        </Group>

        <Group n={5} title="Stack & services">
          <Field label="Stack" hint="Comma-separated">
            <input
              value={stack}
              onChange={(e) => touch(setStack)(e.target.value)}
              placeholder="Next.js, Supabase, Bun"
              className={inputClass}
            />
          </Field>
          <Field label="Third-party services" hint="And what each is used for">
            <Rows
              items={services}
              onChange={touch(setServices)}
              blank={{ name: "", use: "" }}
              addLabel="Add service"
              render={(s, set) => (
                <div className="grid gap-1.5 sm:grid-cols-[180px_minmax(0,1fr)]">
                  <input value={s.name} onChange={(e) => set({ name: e.target.value })} placeholder="Supabase" className={inputClass} />
                  <input value={s.use} onChange={(e) => set({ use: e.target.value })} placeholder="Database, auth, cron" className={inputClass} />
                </div>
              )}
            />
          </Field>
        </Group>

        <Group n={6} title="Everything else" hint="Light Markdown: - bullets, **bold**, `code`, [links](https://…)">
          <Rows
            items={sections}
            onChange={touch(setSections)}
            blank={{ title: "", body: "" }}
            addLabel="Add section"
            render={(s, set) => (
              <div className="space-y-1.5 rounded-xl border border-border p-2">
                <input
                  value={s.title}
                  onChange={(e) => set({ title: e.target.value })}
                  placeholder="Section title"
                  className={`${inputClass} font-medium`}
                />
                <TextArea rows={4} value={s.body} onChange={(v) => set({ body: v })} className="font-mono text-[12.5px]" />
              </div>
            )}
          />
        </Group>
      </div>

      <div className="flex shrink-0 items-center gap-3 border-t border-border px-5 py-3">
        <div className="min-w-0 flex-1 text-[12px]">
          {error ? (
            <span className="flex items-center gap-1.5 text-danger">
              <AlertCircle size={13} className="shrink-0" />
              <span className="truncate">{error}</span>
            </span>
          ) : (
            <span className="hidden text-muted sm:inline">
              Only the name is required. Never paste passwords or keys here.
            </span>
          )}
        </div>
        <Button variant="ghost" size="sm" onClick={requestClose}>
          Cancel
        </Button>
        <Button variant="primary" size="sm" onClick={() => void save()} disabled={!canSave}>
          {saving && <Loader2 size={13} className="animate-spin" />}
          {mode.kind === "edit" ? "Save changes" : "Add project"}
        </Button>
      </div>

      {confirmDiscard && (
        <div className="animate-overlay-in absolute inset-0 z-10 flex items-center justify-center bg-black/50 p-4 backdrop-blur-[2px]">
          <div className="animate-modal-in w-full max-w-sm rounded-2xl border border-border bg-surface-raised p-5 card-shadow-lg">
            <h3 className="text-[15px] font-semibold text-foreground">Discard your changes?</h3>
            <p className="mt-1.5 text-[13px] leading-relaxed text-muted">What you&apos;ve written here hasn&apos;t been saved.</p>
            <div className="mt-5 flex justify-end gap-2">
              <Button variant="secondary" size="sm" onClick={() => setConfirmDiscard(false)} autoFocus>
                Keep writing
              </Button>
              <Button variant="danger" size="sm" onClick={onClose}>
                Discard
              </Button>
            </div>
          </div>
        </div>
      )}
    </ModalShell>
  );
}
