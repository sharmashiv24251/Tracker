import type { FunctionReturnType } from "convex/server";
import type { api } from "@/convex/_generated/api";

type RawProject = FunctionReturnType<typeof api.projects.listPages>[number];
type Filled<T> = NonNullable<T>;

/** A project with its page fields filled in (projects made on the board start bare). */
export type ProjectPage = Omit<
  RawProject,
  "status" | "links" | "facts" | "stack" | "services" | "work" | "sections"
> & {
  status: Filled<RawProject["status"]>;
  links: Filled<RawProject["links"]>;
  facts: Filled<RawProject["facts"]>;
  stack: Filled<RawProject["stack"]>;
  services: Filled<RawProject["services"]>;
  work: Filled<RawProject["work"]>;
  sections: Filled<RawProject["sections"]>;
};
export type ProjectStatus = ProjectPage["status"];

export function withPageDefaults(p: RawProject): ProjectPage {
  return {
    ...p,
    status: p.status ?? "active",
    links: p.links ?? [],
    facts: p.facts ?? [],
    stack: p.stack ?? [],
    services: p.services ?? [],
    work: p.work ?? [],
    sections: p.sections ?? [],
  };
}

export const STATUSES: { id: ProjectStatus; label: string; dot: string; badge: string }[] = [
  { id: "active", label: "Live", dot: "bg-status-done", badge: "bg-status-done-bg text-status-done" },
  {
    id: "building",
    label: "Building",
    dot: "bg-status-progress",
    badge: "bg-status-progress-bg text-status-progress",
  },
  { id: "paused", label: "Paused", dot: "bg-status-hold", badge: "bg-status-hold-bg text-status-hold" },
  {
    id: "archived",
    label: "Archived",
    dot: "bg-status-archived",
    badge: "bg-status-archived-bg text-status-archived",
  },
];

export function statusMeta(status: ProjectStatus) {
  return STATUSES.find((s) => s.id === status) ?? STATUSES[0];
}

export function hostOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
}

/** The whole page as Markdown: paste it into a chat so an agent knows the project. */
export function projectToMarkdown(p: ProjectPage): string {
  const out: string[] = [`# ${p.name}`];
  const meta = [p.kind, statusMeta(p.status).label].filter(Boolean).join(" · ");
  if (meta) out.push(`_${meta}_`);
  if (p.tagline) out.push("", `> ${p.tagline}`);
  if (p.summary) out.push("", p.summary);
  if (p.links.length) {
    out.push("", "## Links", ...p.links.map((l) => `- ${l.label}: ${l.url}`));
  }
  if (p.facts.length) {
    out.push("", "## At a glance", ...p.facts.map((f) => `- **${f.label}:** ${f.value}`));
  }
  if (p.work.length) {
    out.push("", "## Work under it");
    for (const w of p.work) {
      const bits = [w.status ? `(${w.status})` : "", w.what ?? "", w.url ?? ""].filter(Boolean);
      out.push(`- **${w.name}**${bits.length ? ` ${bits.join(" — ")}` : ""}`);
    }
  }
  if (p.stack.length) out.push("", "## Stack", p.stack.join(", "));
  if (p.services.length) {
    out.push(
      "",
      "## Third-party services",
      ...p.services.map((s) => `- **${s.name}**${s.use ? `: ${s.use}` : ""}`),
    );
  }
  for (const s of p.sections) out.push("", `## ${s.title}`, "", s.body);
  return out.join("\n");
}
