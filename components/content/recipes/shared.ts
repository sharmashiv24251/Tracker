import type { FunctionReturnType } from "convex/server";
import type { api } from "@/convex/_generated/api";
import { fileKind } from "@/lib/upload";

export type RecipeItem = FunctionReturnType<typeof api.recipes.list>[number];
export type RecipeResult = RecipeItem["results"][number];

/** "Recipe 01": recipes are numbered in the order they were added. */
export function recipeNumber(n: number): string {
  return String(n).padStart(2, "0");
}

/** What the recipe makes, from its cover result ("Image", "Video", "Audio"…). */
export function recipeMedium(recipe: Pick<RecipeItem, "results">): string | null {
  const type = recipe.results[0]?.contentType;
  if (!type) return null;
  if (type.startsWith("audio/")) return "Audio";
  const kind = fileKind(type);
  return kind === "image" ? "Image" : kind === "video" ? "Video" : "File";
}

/** Common settings, offered as one-click rows in the recipe form. */
export const SETTING_SUGGESTIONS = [
  "Aspect ratio",
  "Resolution",
  "Images",
  "Duration",
  "Voice",
  "Seed",
  "Style",
  "Quality",
];

/** The whole recipe as plain Markdown, to paste into a chat, a doc or another tool. */
export function recipeToMarkdown(recipe: RecipeItem): string {
  const out: string[] = [`# ${recipe.title}`];
  if (recipe.summary) out.push("", recipe.summary);

  const ingredients: string[] = [];
  for (const tool of recipe.tools) {
    ingredients.push(`- **${tool.name}**${tool.use ? `: ${tool.use}` : ""}`);
  }
  if (recipe.model) {
    ingredients.push(`- **Model:** ${recipe.model}${recipe.modelId ? ` (\`${recipe.modelId}\`)` : ""}`);
  }
  if (ingredients.length) out.push("", "## Ingredients", ...ingredients);

  if (recipe.settings.length) {
    out.push("", "## Settings", ...recipe.settings.map((s) => `- **${s.label}:** ${s.value}`));
  }
  if (recipe.inputs) out.push("", "## Inputs", recipe.inputs);
  if (recipe.prompt) out.push("", "## Prompt", "", "```", recipe.prompt, "```");
  if (recipe.steps.length) {
    out.push("", "## Method", ...recipe.steps.map((s, i) => `${i + 1}. ${s}`));
  }
  if (recipe.notes) out.push("", "## Good to know", recipe.notes);
  return out.join("\n");
}

export function wordCount(text: string): number {
  return text.trim() ? text.trim().split(/\s+/).length : 0;
}
