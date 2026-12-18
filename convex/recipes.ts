// Recipes: how a result we were happy with was made (tools, model, settings, prompt, method),
// so anyone on the team can make it again.
import { v } from "convex/values";
import { MutationCtx, QueryCtx, mutation, query } from "./_generated/server";
import { Doc } from "./_generated/dataModel";
import { fileRef, recipeSetting, recipeTool } from "./schema";
import { FileRef, ResolvedFile, assertFilesExist, deleteFiles, resolveFiles } from "./fileRefs";
import { PersonSummary, personSummary } from "./helpers";

const LIST_LIMIT = 200;
const MAX_TITLE = 200;
const MAX_SHORT = 120;
const MAX_TEXT = 5000;
const MAX_PROMPT = 20000;
const MAX_RESULTS = 12;
const MAX_ROWS = 24;

type RecipeView = Doc<"recipes"> & {
  results: ResolvedFile[];
  addedBy: PersonSummary | null;
};

async function enrich(ctx: QueryCtx, recipe: Doc<"recipes">): Promise<RecipeView> {
  return {
    ...recipe,
    results: await resolveFiles(ctx, recipe.resultIds),
    addedBy: recipe.addedById
      ? personSummary(await ctx.db.get("people", recipe.addedById))
      : null,
  };
}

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

const fields = {
  title: v.string(),
  summary: v.optional(v.string()),
  resultIds: v.array(fileRef),
  tools: v.array(recipeTool),
  model: v.optional(v.string()),
  modelId: v.optional(v.string()),
  settings: v.array(recipeSetting),
  inputs: v.optional(v.string()),
  prompt: v.optional(v.string()),
  steps: v.array(v.string()),
  notes: v.optional(v.string()),
};

type Fields = {
  title: string;
  summary?: string;
  resultIds: FileRef[];
  tools: { name: string; use?: string }[];
  model?: string;
  modelId?: string;
  settings: { label: string; value: string }[];
  inputs?: string;
  prompt?: string;
  steps: string[];
  notes?: string;
};

/** Trims, caps and drops empty rows; throws on what can't be saved. */
async function normalize(ctx: MutationCtx, args: Fields): Promise<Fields> {
  const title = clean(args.title, MAX_TITLE);
  if (!title) throw new Error("Give the recipe a name");
  const resultIds = [...new Set(args.resultIds)];
  if (resultIds.length > MAX_RESULTS) throw new Error(`At most ${MAX_RESULTS} results`);
  await assertFilesExist(ctx, resultIds, "A result file is missing; upload it again");
  const tools = args.tools
    .map((t) => ({ name: clean(t.name, MAX_SHORT), use: clean(t.use, MAX_TITLE) }))
    .filter((t): t is { name: string; use: string | undefined } => t.name !== undefined)
    .slice(0, MAX_ROWS);
  const settings = args.settings
    .map((s) => ({ label: clean(s.label, MAX_SHORT), value: clean(s.value, MAX_TITLE) }))
    .filter((s): s is { label: string; value: string } => !!s.label && !!s.value)
    .slice(0, MAX_ROWS);
  const steps = args.steps
    .map((s) => cleanBlock(s, MAX_TEXT))
    .filter((s): s is string => s !== undefined)
    .slice(0, MAX_ROWS);
  return {
    title,
    summary: clean(args.summary, MAX_TEXT),
    resultIds,
    tools,
    model: clean(args.model, MAX_SHORT),
    modelId: clean(args.modelId, MAX_SHORT),
    settings,
    inputs: cleanBlock(args.inputs, MAX_TEXT),
    prompt: cleanBlock(args.prompt, MAX_PROMPT),
    steps,
    notes: cleanBlock(args.notes, MAX_TEXT),
  };
}

/** Newest first. */
export const list = query({
  args: {},
  handler: async (ctx) => {
    const recipes = await ctx.db.query("recipes").order("desc").take(LIST_LIMIT);
    const out: RecipeView[] = [];
    for (const recipe of recipes) out.push(await enrich(ctx, recipe));
    return out;
  },
});

export const get = query({
  args: { id: v.id("recipes") },
  handler: async (ctx, args) => {
    const recipe = await ctx.db.get("recipes", args.id);
    return recipe ? await enrich(ctx, recipe) : null;
  },
});

export const create = mutation({
  args: { ...fields, addedById: v.optional(v.id("people")) },
  returns: v.id("recipes"),
  handler: async (ctx, args) => {
    const { addedById, ...rest } = args;
    if (addedById && !(await ctx.db.get("people", addedById))) {
      throw new Error("Person not found");
    }
    return await ctx.db.insert("recipes", { ...(await normalize(ctx, rest)), addedById });
  },
});

/** Replaces the whole recipe. Result files that were dropped are deleted. */
export const update = mutation({
  args: { id: v.id("recipes"), ...fields },
  returns: v.null(),
  handler: async (ctx, args) => {
    const { id, ...rest } = args;
    const existing = await ctx.db.get("recipes", id);
    if (!existing) throw new Error("Recipe not found");
    const next = await normalize(ctx, rest);
    await ctx.db.replace("recipes", id, { ...next, addedById: existing.addedById });
    const kept = new Set<string>(next.resultIds);
    await deleteFiles(
      ctx,
      existing.resultIds.filter((r) => !kept.has(r)),
    );
    return null;
  },
});

export const remove = mutation({
  args: { id: v.id("recipes") },
  returns: v.null(),
  handler: async (ctx, args) => {
    const recipe = await ctx.db.get("recipes", args.id);
    if (!recipe) return null;
    await deleteFiles(ctx, recipe.resultIds);
    await ctx.db.delete("recipes", args.id);
    return null;
  },
});
