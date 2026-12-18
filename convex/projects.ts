// Projects: the one shared entity. Software tasks, content to-dos, references and channels
// all point at a project, and its page (what it is, links, stack, third-party services, the
// work under it, and anything else a new teammate or an agent needs) lives on the same row.
import { v } from "convex/values";
import { MutationCtx, QueryCtx, mutation, query } from "./_generated/server";
import { Doc, Id } from "./_generated/dataModel";
import {
  projectFact,
  projectLink,
  projectPageStatus,
  projectSection,
  projectService,
  projectWork,
} from "./schema";
import { PersonSummary, deleteCommentsFor, personSummary } from "./helpers";
import { deleteFiles } from "./fileRefs";

export const PROJECT_PALETTE = [
  "#5c6ce0",
  "#e5484d",
  "#1a9e6f",
  "#c8760a",
  "#0891b2",
  "#a855f7",
  "#d6409f",
  "#65a30d",
];

const LIST_LIMIT = 200;
const BATCH = 1000;
const MAX_NAME = 120;
const MAX_SHORT = 200;
const MAX_TEXT = 5000;
const MAX_BODY = 30000;
const MAX_URL = 2000;
const MAX_ROWS = 40;
const MAX_SECTIONS = 30;

function clean(value: string | undefined, max: number): string | undefined {
  const t = value?.trim();
  if (!t) return undefined;
  return t.length > max ? t.slice(0, max) : t;
}

/** Keeps the multi-line text as written (only trims the ends). */
function cleanBlock(value: string | undefined, max: number): string | undefined {
  const t = value?.replace(/^\s*\n|\s+$/g, "");
  if (!t?.trim()) return undefined;
  return t.length > max ? t.slice(0, max) : t;
}

/** Adds https:// to bare domains; refuses anything that isn't http(s). */
function cleanUrl(value: string | undefined): string | undefined {
  const t = clean(value, MAX_URL);
  if (!t) return undefined;
  const withScheme = /^[a-z][a-z0-9+.-]*:/i.test(t) ? t : `https://${t}`;
  try {
    const url = new URL(withScheme);
    return url.protocol === "http:" || url.protocol === "https:" ? withScheme : undefined;
  } catch {
    return undefined;
  }
}

export const pageFields = {
  name: v.string(),
  tagline: v.optional(v.string()),
  kind: v.optional(v.string()),
  status: projectPageStatus,
  color: v.optional(v.string()),
  summary: v.optional(v.string()),
  links: v.array(projectLink),
  facts: v.array(projectFact),
  stack: v.array(v.string()),
  services: v.array(projectService),
  work: v.array(projectWork),
  sections: v.array(projectSection),
};

export type ProjectPageFields = {
  name: string;
  tagline?: string;
  kind?: string;
  status: NonNullable<Doc<"projects">["status"]>;
  color?: string;
  summary?: string;
  links: { label: string; url: string }[];
  facts: { label: string; value: string }[];
  stack: string[];
  services: { name: string; use?: string }[];
  work: { name: string; what?: string; url?: string; status?: string }[];
  sections: { title: string; body: string }[];
};

type Normalized = Omit<ProjectPageFields, "color"> & { color: string | undefined };

/** Trims, caps and drops empty rows; throws on what can't be saved. */
export function normalizeProjectPage(args: ProjectPageFields): Normalized {
  const name = clean(args.name, MAX_NAME);
  if (!name) throw new Error("Give the project a name");
  const color = clean(args.color, 20);
  if (color && !/^#[0-9a-f]{6}$/i.test(color)) throw new Error("Color must look like #5c6ce0");

  const links = args.links
    .map((l) => ({ label: clean(l.label, MAX_SHORT), url: cleanUrl(l.url) }))
    .filter((l): l is { label: string; url: string } => !!l.url)
    .map((l) => ({ label: l.label ?? new URL(l.url).hostname.replace(/^www\./, ""), url: l.url }))
    .slice(0, MAX_ROWS);
  const facts = args.facts
    .map((f) => ({ label: clean(f.label, MAX_SHORT), value: clean(f.value, MAX_TEXT) }))
    .filter((f): f is { label: string; value: string } => !!f.label && !!f.value)
    .slice(0, MAX_ROWS);
  const stack = [
    ...new Set(args.stack.map((s) => clean(s, MAX_SHORT)).filter((s): s is string => !!s)),
  ].slice(0, MAX_ROWS);
  const services = args.services
    .map((s) => ({ name: clean(s.name, MAX_SHORT), use: clean(s.use, MAX_TEXT) }))
    .filter((s): s is { name: string; use: string | undefined } => !!s.name)
    .slice(0, MAX_ROWS);
  const work = args.work
    .map((w) => ({
      name: clean(w.name, MAX_SHORT),
      what: clean(w.what, MAX_TEXT),
      url: cleanUrl(w.url),
      status: clean(w.status, 60),
    }))
    .filter(
      (w): w is { name: string; what: string | undefined; url: string | undefined; status: string | undefined } =>
        !!w.name,
    )
    .slice(0, MAX_ROWS);
  const sections = args.sections
    .map((s) => ({ title: clean(s.title, MAX_SHORT), body: cleanBlock(s.body, MAX_BODY) }))
    .filter((s): s is { title: string; body: string } => !!s.title && !!s.body)
    .slice(0, MAX_SECTIONS);

  return {
    name,
    tagline: clean(args.tagline, MAX_SHORT),
    kind: clean(args.kind, 60),
    status: args.status,
    color,
    summary: cleanBlock(args.summary, MAX_TEXT),
    links,
    facts,
    stack,
    services,
    work,
    sections,
  };
}


/** Projects in page order: ordered ones first, then the rest by name. */
function byPageOrder(a: Doc<"projects">, b: Doc<"projects">): number {
  const ao = a.order ?? Number.POSITIVE_INFINITY;
  const bo = b.order ?? Number.POSITIVE_INFINITY;
  if (ao !== bo) return ao - bo;
  return a.name.localeCompare(b.name);
}

async function pageOrdered(ctx: QueryCtx): Promise<Doc<"projects">[]> {
  return (await ctx.db.query("projects").take(LIST_LIMIT)).sort(byPageOrder);
}

async function nextColor(ctx: MutationCtx): Promise<string> {
  const count = (await ctx.db.query("projects").take(LIST_LIMIT)).length;
  return PROJECT_PALETTE[count % PROJECT_PALETTE.length];
}

async function nextOrder(ctx: MutationCtx): Promise<number> {
  const all = await ctx.db.query("projects").take(LIST_LIMIT);
  return all.reduce((max, p) => Math.max(max, (p.order ?? -1) + 1), 0);
}

async function assertNameFree(ctx: QueryCtx, name: string, except?: Id<"projects">) {
  const key = name.toLowerCase();
  const all = await ctx.db.query("projects").take(LIST_LIMIT);
  if (all.some((p) => p._id !== except && p.name.trim().toLowerCase() === key)) {
    throw new Error(`There's already a project called "${name}"`);
  }
}

/** Every project, by name (pickers, filters, the software board). */
export const list = query({
  args: {},
  handler: async (ctx) => {
    return await ctx.db.query("projects").withIndex("by_name").order("asc").take(LIST_LIMIT);
  },
});

/** Every project with its channels, by name (the content space). */
export const listWithChannels = query({
  args: {},
  handler: async (ctx) => {
    const projects = await ctx.db.query("projects").withIndex("by_name").order("asc").take(LIST_LIMIT);
    const out: (Doc<"projects"> & { channels: Doc<"channels">[] })[] = [];
    for (const project of projects) {
      const channels = await ctx.db
        .query("channels")
        .withIndex("by_projectId", (q) => q.eq("projectId", project._id))
        .take(LIST_LIMIT);
      out.push({ ...project, channels });
    }
    return out;
  },
});

/** Every project in page order, with who last edited its page (the Projects space). */
export const listPages = query({
  args: {},
  handler: async (ctx) => {
    const out: (Doc<"projects"> & { updatedBy: PersonSummary | null })[] = [];
    for (const p of await pageOrdered(ctx)) {
      out.push({
        ...p,
        updatedBy: p.updatedById ? personSummary(await ctx.db.get("people", p.updatedById)) : null,
      });
    }
    return out;
  },
});

/** What hangs off a project: software tasks, content to-dos, references, channels. */
export const connections = query({
  args: { id: v.id("projects") },
  handler: async (ctx, args) => {
    const tasks = await ctx.db
      .query("tasks")
      .withIndex("by_project", (q) => q.eq("projectId", args.id))
      .take(BATCH);
    const live = (t: Doc<"tasks">) => t.status !== "done" && t.status !== "archived";
    const software = tasks.filter((t) => (t.space ?? "coding") === "coding");
    const content = tasks.filter((t) => t.space === "content");
    const references = await ctx.db
      .query("references")
      .withIndex("by_projectId", (q) => q.eq("projectId", args.id))
      .take(BATCH);
    const channels = await ctx.db
      .query("channels")
      .withIndex("by_projectId", (q) => q.eq("projectId", args.id))
      .take(LIST_LIMIT);
    return {
      softwareOpen: software.filter(live).length,
      softwareTotal: software.length,
      contentOpen: content.filter(live).length,
      contentTotal: content.length,
      references: references.length,
      channels,
    };
  },
});

/** Quick add by name (software board's project manager). */
export const create = mutation({
  args: { name: v.string() },
  handler: async (ctx, args) => {
    const name = args.name.trim();
    if (!name) throw new Error("Project name is required");
    await assertNameFree(ctx, name);
    return await ctx.db.insert("projects", {
      name,
      color: await nextColor(ctx),
      status: "active",
      order: await nextOrder(ctx),
    });
  },
});

/** Rename (software board's project manager). */
export const update = mutation({
  args: { id: v.id("projects"), name: v.string() },
  handler: async (ctx, args) => {
    const name = args.name.trim();
    if (!name) throw new Error("Project name is required");
    await assertNameFree(ctx, name, args.id);
    await ctx.db.patch("projects", args.id, { name });
    return null;
  },
});

/** A new project with its page. */
export const createPage = mutation({
  args: { ...pageFields, byId: v.optional(v.id("people")) },
  returns: v.id("projects"),
  handler: async (ctx, args) => {
    const { byId, ...rest } = args;
    if (byId && !(await ctx.db.get("people", byId))) throw new Error("Person not found");
    const page = normalizeProjectPage(rest);
    await assertNameFree(ctx, page.name);
    return await ctx.db.insert("projects", {
      ...page,
      color: page.color ?? (await nextColor(ctx)),
      order: await nextOrder(ctx),
      updatedById: byId,
      updatedAt: Date.now(),
    });
  },
});

/** Replaces the project's page (keeps its place in the list and everything filed under it). */
export const updatePage = mutation({
  args: { id: v.id("projects"), ...pageFields, byId: v.optional(v.id("people")) },
  returns: v.null(),
  handler: async (ctx, args) => {
    const { id, byId, ...rest } = args;
    const existing = await ctx.db.get("projects", id);
    if (!existing) throw new Error("Project not found");
    if (byId && !(await ctx.db.get("people", byId))) throw new Error("Person not found");
    const page = normalizeProjectPage(rest);
    await assertNameFree(ctx, page.name, id);
    await ctx.db.replace("projects", id, {
      ...page,
      color: page.color ?? existing.color,
      order: existing.order ?? (await nextOrder(ctx)),
      updatedById: byId ?? existing.updatedById,
      updatedAt: Date.now(),
    });
    return null;
  },
});

/** Moves a project one place up or down the Projects list. */
export const move = mutation({
  args: { id: v.id("projects"), direction: v.union(v.literal("up"), v.literal("down")) },
  returns: v.null(),
  handler: async (ctx, args) => {
    const list = await pageOrdered(ctx);
    const i = list.findIndex((p) => p._id === args.id);
    const j = args.direction === "up" ? i - 1 : i + 1;
    if (i < 0 || j < 0 || j >= list.length) return null;
    [list[i], list[j]] = [list[j], list[i]];
    // Renumber the whole list so projects without an order get one too.
    for (let k = 0; k < list.length; k++) {
      if (list[k].order !== k) await ctx.db.patch("projects", list[k]._id, { order: k });
    }
    return null;
  },
});

/**
 * Deletes the project with its software tasks and channels. Content to-dos and references
 * filed under it are kept and become unsorted.
 */
export const remove = mutation({
  args: { id: v.id("projects") },
  handler: async (ctx, args) => {
    const tasks = await ctx.db
      .query("tasks")
      .withIndex("by_project", (q) => q.eq("projectId", args.id))
      .take(BATCH);
    for (const task of tasks) {
      if (task.space === "content") {
        await ctx.db.patch("tasks", task._id, { projectId: undefined, channelId: undefined });
        continue;
      }
      const subtasks = await ctx.db
        .query("subtasks")
        .withIndex("by_task", (q) => q.eq("taskId", task._id))
        .take(BATCH);
      for (const subtask of subtasks) {
        await ctx.db.delete("subtasks", subtask._id);
      }
      await deleteFiles(ctx, task.attachmentIds ?? []);
      await deleteCommentsFor(ctx, { taskId: task._id });
      await ctx.db.delete("tasks", task._id);
    }
    const references = await ctx.db
      .query("references")
      .withIndex("by_projectId", (q) => q.eq("projectId", args.id))
      .take(BATCH);
    for (const ref of references) {
      await ctx.db.patch("references", ref._id, { projectId: undefined, channelId: undefined });
    }
    const channels = await ctx.db
      .query("channels")
      .withIndex("by_projectId", (q) => q.eq("projectId", args.id))
      .take(BATCH);
    for (const channel of channels) {
      await ctx.db.delete("channels", channel._id);
    }
    // LEGACY: unlink campaigns that mapped to it.
    for (const campaign of await ctx.db.query("campaigns").take(LIST_LIMIT)) {
      if (campaign.projectId === args.id) {
        await ctx.db.patch("campaigns", campaign._id, { projectId: undefined });
      }
    }
    await ctx.db.delete("projects", args.id);
    return null;
  },
});

export const setColor = mutation({
  args: { id: v.id("projects"), color: v.string() },
  returns: v.null(),
  handler: async (ctx, args) => {
    if (!/^#[0-9a-f]{6}$/i.test(args.color)) throw new Error("Color must look like #5c6ce0");
    if (!(await ctx.db.get("projects", args.id))) throw new Error("Project not found");
    await ctx.db.patch("projects", args.id, { color: args.color });
    return null;
  },
});
