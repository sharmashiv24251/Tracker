"use client";

import { ReactNode } from "react";
import { useMutation } from "convex/react";
import { ArrowDown, ArrowUp, ArrowUpRight, Bot, Pencil, Trash2 } from "lucide-react";
import { api } from "@/convex/_generated/api";
import { HoldButton } from "@/components/ui/HoldButton";
import { CopyButton } from "@/components/content/recipes/CopyButton";
import { fullDate, relativeTime, useNow } from "@/components/content/references/time";
import { firstName } from "@/lib/identity";
import { useNav } from "@/lib/nav";
import { Markdown, renderInline } from "@/lib/markdown";
import { ProjectPage, hostOf, projectToMarkdown, statusMeta } from "./shared";
import { ProjectConnections } from "./ProjectConnections";

const iconBtn =
  "inline-flex size-8 items-center justify-center rounded-lg text-muted transition-colors hover:bg-surface-hover hover:text-foreground disabled:pointer-events-none disabled:opacity-30";

function Section({ title, children, id }: { title: string; children: ReactNode; id?: string }) {
  return (
    <section className="scroll-mt-4 space-y-3" id={id}>
      <div className="flex items-center gap-2">
        <h3 className="shrink-0 font-mono text-[10.5px] font-medium uppercase tracking-[0.14em] text-muted">
          {title}
        </h3>
        <div className="h-px flex-1 bg-border" />
      </div>
      {children}
    </section>
  );
}

function slug(s: string, i: number) {
  return `s-${i}-${s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "")}`;
}

/** One project, read like a handbook page. */
export function ProjectDoc({
  page,
  isFirst,
  isLast,
  onEdit,
}: {
  page: ProjectPage;
  isFirst: boolean;
  isLast: boolean;
  onEdit: (page: ProjectPage) => void;
}) {
  const move = useMutation(api.projects.move);
  const remove = useMutation(api.projects.remove);
  const { go } = useNav();
  const now = useNow();
  const status = statusMeta(page.status);
  const hasAside =
    page.links.length > 0 || page.facts.length > 0 || page.stack.length > 0 || page.services.length > 0;

  return (
    <article className="mx-auto w-full max-w-6xl px-4 pb-16 pt-5 sm:px-8 md:pt-7">
      {/* Title block */}
      <header className="animate-fade-up space-y-3">
        <div className="flex items-center gap-2">
          <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2 font-mono text-[11px] font-medium uppercase tracking-[0.12em] text-muted">
            <span className="size-2.5 rounded-full" style={{ background: page.color }} aria-hidden />
            {page.kind && <span className="truncate">{page.kind}</span>}
            <span className={`rounded-full px-2 py-0.5 normal-case tracking-normal ${status.badge}`}>
              {status.label}
            </span>
          </div>
          <div className="flex shrink-0 items-center gap-0.5">
            <CopyButton
              text={projectToMarkdown(page)}
              label="Copy for an agent"
              labelClassName="hidden sm:inline"
              className="h-8 rounded-lg px-2.5 text-[12px] font-medium text-muted-strong hover:bg-surface-hover hover:text-foreground"
            />
            <button
              type="button"
              className={iconBtn}
              disabled={isFirst}
              onClick={() => void move({ id: page._id, direction: "up" })}
              title="Move up the list"
              aria-label="Move up the list"
            >
              <ArrowUp size={14} />
            </button>
            <button
              type="button"
              className={iconBtn}
              disabled={isLast}
              onClick={() => void move({ id: page._id, direction: "down" })}
              title="Move down the list"
              aria-label="Move down the list"
            >
              <ArrowDown size={14} />
            </button>
            <button type="button" className={iconBtn} onClick={() => onEdit(page)} title="Edit" aria-label="Edit project">
              <Pencil size={14} />
            </button>
            <HoldButton
              onConfirm={() => {
                go({ projectPageId: null });
                void remove({ id: page._id });
              }}
              variant="quiet"
              size="icon"
              title="Hold to delete the project and its software tasks (content stays, unsorted)"
              aria-label="Hold to delete project"
            >
              <Trash2 size={14} />
            </HoldButton>
          </div>
        </div>
        <h2 className="font-heading text-[30px] font-bold leading-[1.05] tracking-tight text-foreground [font-stretch:110%] sm:text-[40px]">
          {page.name}
        </h2>
        {page.tagline && (
          <p className="max-w-2xl text-[16px] leading-snug text-foreground/85 sm:text-[18px]">{page.tagline}</p>
        )}
        {page.summary && (
          <div className="max-w-2xl">
            <Markdown text={page.summary} className="text-[14px]" />
          </div>
        )}
        {page.sections.length > 2 && (
          <nav aria-label="On this page" className="flex flex-wrap gap-1.5 pt-1">
            {page.sections.map((s, i) => (
              <a
                key={i}
                href={`#${slug(s.title, i)}`}
                className="rounded-full border border-border bg-surface px-2.5 py-1 text-[12px] text-muted-strong transition-colors hover:border-border-strong hover:text-foreground"
              >
                {s.title}
              </a>
            ))}
          </nav>
        )}
      </header>

      <div className="mt-7">
        <ProjectConnections projectId={page._id} />
      </div>

      <div
        className={`mt-8 grid gap-8 ${hasAside ? "xl:grid-cols-[minmax(0,1fr)_320px] xl:gap-10" : ""}`}
      >
        {/* Main column */}
        <div className="min-w-0 space-y-9">
          {page.work.length > 0 && (
            <Section title="The work">
              <div className="grid gap-3 sm:grid-cols-2">
                {page.work.map((w, i) => {
                  const inner = (
                    <>
                      <div className="flex items-start gap-2">
                        <span className="min-w-0 flex-1 font-heading text-[15px] font-bold text-foreground [font-stretch:105%]">
                          {w.name}
                        </span>
                        {w.status && (
                          <span className="shrink-0 rounded-full border border-border px-2 py-0.5 text-[11px] text-muted-strong">
                            {w.status}
                          </span>
                        )}
                      </div>
                      {w.what && (
                        <p className="mt-1.5 text-[12.5px] leading-relaxed text-muted">{renderInline(w.what)}</p>
                      )}
                      {w.url && (
                        <span className="mt-2.5 inline-flex items-center gap-1 font-mono text-[11.5px] text-accent">
                          {hostOf(w.url)}
                          <ArrowUpRight size={12} />
                        </span>
                      )}
                    </>
                  );
                  const cls =
                    "flex flex-col rounded-xl border border-border bg-surface p-4 transition-colors";
                  return w.url ? (
                    <a
                      key={i}
                      href={w.url}
                      target="_blank"
                      rel="noreferrer noopener"
                      className={`${cls} hover:border-border-strong hover:bg-surface-raised`}
                    >
                      {inner}
                    </a>
                  ) : (
                    <div key={i} className={cls}>
                      {inner}
                    </div>
                  );
                })}
              </div>
            </Section>
          )}

          {page.sections.map((s, i) => (
            <Section key={i} title={s.title} id={slug(s.title, i)}>
              <Markdown text={s.body} />
            </Section>
          ))}

          {page.work.length === 0 && page.sections.length === 0 && (
            <p className="text-[13px] text-muted">
              Nothing written yet.{" "}
              <button type="button" onClick={() => onEdit(page)} className="text-accent hover:underline">
                Add the details
              </button>
            </p>
          )}
        </div>

        {/* Aside: the quick reference */}
        {hasAside && (
          <aside className="min-w-0 space-y-8 xl:sticky xl:top-6 xl:self-start">
            {page.links.length > 0 && (
              <Section title="Links">
                <ul className="divide-y divide-border overflow-hidden rounded-xl border border-border bg-surface">
                  {page.links.map((l, i) => (
                    <li key={i}>
                      <a
                        href={l.url}
                        target="_blank"
                        rel="noreferrer noopener"
                        className="group flex items-center gap-3 px-3.5 py-2.5 transition-colors hover:bg-surface-hover"
                      >
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-[13px] font-medium text-foreground">{l.label}</span>
                          <span className="block truncate font-mono text-[11px] text-muted">{hostOf(l.url)}</span>
                        </span>
                        <ArrowUpRight
                          size={14}
                          className="shrink-0 text-muted transition-transform group-hover:-translate-y-0.5 group-hover:translate-x-0.5 group-hover:text-accent"
                        />
                      </a>
                    </li>
                  ))}
                </ul>
              </Section>
            )}

            {page.facts.length > 0 && (
              <Section title="At a glance">
                <dl className="space-y-2.5">
                  {page.facts.map((f, i) => (
                    <div key={i} className="rounded-xl border border-border bg-surface px-3.5 py-2.5">
                      <dt className="text-[11px] text-muted">{f.label}</dt>
                      <dd className="mt-0.5 text-[13px] leading-snug text-foreground">{renderInline(f.value)}</dd>
                    </div>
                  ))}
                </dl>
              </Section>
            )}

            {page.stack.length > 0 && (
              <Section title="Stack">
                <div className="flex flex-wrap gap-1.5">
                  {page.stack.map((s) => (
                    <span
                      key={s}
                      className="rounded-md border border-border bg-surface px-2 py-1 font-mono text-[11.5px] text-muted-strong"
                    >
                      {s}
                    </span>
                  ))}
                </div>
              </Section>
            )}

            {page.services.length > 0 && (
              <Section title="Third-party services">
                <ul className="divide-y divide-border overflow-hidden rounded-xl border border-border bg-surface">
                  {page.services.map((s, i) => (
                    <li key={i} className="px-3.5 py-2.5">
                      <div className="text-[13px] font-semibold text-foreground">{s.name}</div>
                      {s.use && (
                        <div className="mt-0.5 text-[12.5px] leading-snug text-muted">{renderInline(s.use)}</div>
                      )}
                    </li>
                  ))}
                </ul>
              </Section>
            )}
          </aside>
        )}
      </div>

      <footer className="mt-12 flex flex-wrap items-center gap-x-2 gap-y-1 border-t border-border pt-4 text-[12px] text-muted">
        <Bot size={13} className="shrink-0" />
        <span>Agents: &ldquo;Copy for an agent&rdquo; gives you this whole page as Markdown.</span>
        {page.updatedAt && (
          <span className="ml-auto font-mono text-[11px]" title={fullDate(page.updatedAt)}>
            Updated {relativeTime(page.updatedAt, now)}
            {page.updatedBy ? ` by ${firstName(page.updatedBy.name)}` : ""}
          </span>
        )}
      </footer>
    </article>
  );
}
